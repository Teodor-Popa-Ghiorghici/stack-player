/* One decode: an FFmpeg process turning one file (from a start time) into float32 PCM.
   Output is held back until the consumer grants credit (frames it has room for), so a
   long hi-res file never sits decoded in memory: FFmpeg is paused through its pipe. */
import { spawn } from 'node:child_process';
import { decodeArgs } from './args.js';
import { parseWavHead } from './wavhead.js';
import { parseInfo, errorLines } from './info.js';

/** @typedef {import('./info.js').SourceInfo} SourceInfo */
/** @typedef {import('./mp4.js').Mp4Trim} Mp4Trim */
/**
 * @typedef {object} SessionHandlers
 * @property {(f: {rate: number, channels: number, info: SourceInfo | null, spawnMs: number}) => void} format
 * @property {(data: Float32Array) => void} pcm   interleaved, whole frames
 * @property {(frames: number) => void} end
 * @property {(message: string) => void} error
 */

/**
 * @param {{bin: string, path: string, start?: number, rate?: number, trim?: Mp4Trim | null}} o
 * @param {SessionHandlers} on
 */
export function startSession(o, on) {
  const t0 = performance.now();
  const trim = o.trim || null;
  /* priming FFmpeg does not drop itself: seek past it instead of cutting samples */
  const skipSec = trim && trim.skip ? trim.skip / trim.timescale : 0;
  const start = Math.max(0, o.start || 0);
  const proc = spawn(o.bin, decodeArgs({ path: o.path, start: start + skipSec, rate: o.rate }), {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let stderr = '';
  /** @type {SourceInfo | null} */
  let info = null;
  /** @type {{rate: number, channels: number} | null} */
  let fmt = null;
  /** @type {Buffer} */
  let head = Buffer.alloc(0);
  /** @type {Buffer[]} */
  let held = [];
  let heldBytes = 0;
  let credit = 0; /* frames the consumer can take */
  let sent = 0;
  let limit = Infinity; /* frames left in the track from `start` (MP4 end padding) */
  let done = false;
  let formatSent = false;
  /** @type {(() => void) | null} set once stdout has ended: hands out the rest on credit */
  let ended = null;

  const bytesPerFrame = () => (fmt ? fmt.channels * 4 : 8);
  /* B23: a plain SIGTERM waits until FFmpeg's blocked write to our paused pipe returns, which
     it never does, so every seek and skip left a process (and its buffers) behind */
  const kill = () => {
    proc.stdout.destroy();
    proc.kill('SIGKILL');
  };
  const finish = () => {
    if (done) return;
    done = true;
    on.end(sent);
    kill();
  };

  function sendFormat() {
    if (formatSent || !fmt) return;
    /* stderr usually has the input's description by now; a missing one is not worth waiting for */
    formatSent = true;
    if (trim) {
      const rate = fmt.rate;
      limit = Math.max(0, Math.round((trim.frames * rate) / trim.timescale) - Math.round(start * rate));
    }
    on.format({ rate: fmt.rate, channels: fmt.channels, info, spawnMs: performance.now() - t0 });
  }

  function pump() {
    if (!formatSent || done) return;
    if (!fmt) return;
    const bpf = bytesPerFrame();
    while (credit > 0 && heldBytes >= bpf && sent < limit) {
      const all = held.length === 1 ? held[0] : Buffer.concat(held);
      const frames = Math.min(Math.floor(all.length / bpf), credit, limit - sent);
      const out = new Float32Array(frames * fmt.channels);
      Buffer.from(out.buffer).set(all.subarray(0, frames * bpf));
      const rest = all.subarray(frames * bpf);
      held = rest.length ? [Buffer.from(rest)] : [];
      heldBytes = rest.length;
      credit -= frames;
      sent += frames;
      on.pcm(out);
    }
    if (sent >= limit) return finish();
    if (credit <= 0 || heldBytes > 1 << 20) proc.stdout.pause();
    else proc.stdout.resume();
  }

  proc.stderr.on('data', (d) => {
    if (stderr.length < 64 * 1024) stderr += d;
    if (!info) info = parseInfo(stderr);
  });
  proc.stdout.on('data', (/** @type {Buffer} */ d) => {
    if (done) return;
    if (!fmt) {
      head = Buffer.concat([head, d]);
      let h;
      try {
        h = parseWavHead(head);
      } catch (e) {
        done = true;
        kill();
        return on.error(String(/** @type {any} */ (e).message));
      }
      if (!h) return;
      fmt = { rate: h.rate, channels: h.channels };
      d = head.subarray(h.dataAt);
      sendFormat();
    }
    if (d.length) {
      held.push(d);
      heldBytes += d.length;
    }
    pump();
  });
  proc.stdout.on('end', () => {
    if (done) return;
    if (!fmt) {
      done = true;
      return on.error(errorLines(stderr) || 'the decoder produced nothing');
    }
    /* the last bytes: hand out what credit allows, then wait for more credit */
    const drain = () => {
      pump();
      if (!done && heldBytes < bytesPerFrame()) finish();
    };
    ended = drain;
    drain();
  });
  proc.on('error', (e) => {
    if (done) return;
    done = true;
    on.error(/** @type {any} */ (e).code === 'ENOENT' ? `decoder not found (${o.bin})` : String(e.message));
  });

  return {
    /** @param {number} frames */
    credit(frames) {
      if (done || !(frames > 0)) return;
      credit += frames;
      if (ended) ended();
      else pump();
    },
    close() {
      done = true;
      kill();
    },
    pid: () => proc.pid,
  };
}
