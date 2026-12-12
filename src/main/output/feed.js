/* One FFmpeg process turning a file into raw PCM for stack-out, from a start time, at most
   `limit` frames (MP4 end padding). Back-pressure is the sidecar's pipe: the next chunk is
   read only after the last one was taken. */
import { spawn } from 'node:child_process';
import { feedArgs } from './pcm.js';

/** @typedef {import('./frames.js').PcmFormat} PcmFormat */

/**
 * @param {{bin: string, path: string, start: number, fmt: PcmFormat, own: PcmFormat, limit?: number,
 *   data: (b: Buffer) => Promise<void>, end: (frames: number) => void, error: (msg: string) => void}} o
 * @returns {{stop: () => void}}
 */
export function startFeed(o) {
  const p = spawn(o.bin, feedArgs(o), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const bpf = o.fmt.channels * o.fmt.container;
  let stopped = false;
  let err = '';
  p.stderr.on('data', (d) => (err.length < 4000 ? (err += d) : 0));
  p.on('error', (e) => {
    if (!stopped) o.error(String(e.message));
    stopped = true;
  });
  void (async () => {
    let frames = 0;
    let carry = Buffer.alloc(0);
    const limit = o.limit ?? Infinity;
    try {
      for await (const chunk of p.stdout) {
        if (stopped) break;
        /* whole frames only, so `frames` is exact and a cut at the limit lands on a frame */
        let b = carry.length ? Buffer.concat([carry, chunk]) : chunk;
        const whole = Math.floor(b.length / bpf) * bpf;
        carry = Buffer.from(b.subarray(whole));
        b = b.subarray(0, Math.min(whole, (limit - frames) * bpf));
        if (b.length) {
          frames += b.length / bpf;
          await o.data(b);
        }
        if (frames >= limit) break;
      }
    } catch {}
    if (stopped) return;
    stopped = true;
    p.kill();
    if (!frames && err) o.error(err.trim().split('\n').slice(-1)[0] || 'the decoder produced nothing');
    else o.end(frames);
  })();
  return {
    stop() {
      stopped = true;
      p.kill();
    },
  };
}

/**
 * FFmpeg's description of a file's first audio stream (no output: it stops after printing).
 * @param {string} bin @param {string} path @param {(text: string) => any} parse
 */
export function probe(bin, path, parse) {
  return new Promise((resolve) => {
    let err = '';
    const p = spawn(bin, ['-hide_banner', '-nostdin', '-i', path], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    p.stderr.on('data', (d) => (err += d));
    p.on('error', () => resolve(null));
    p.on('close', () => resolve(parse(err)));
  });
}
