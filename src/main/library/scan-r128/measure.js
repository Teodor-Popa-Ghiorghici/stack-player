/* One file's loudness: our FFmpeg decodes it to float stereo exactly as playback hears it
   (mono doubled, wider layouts folded), and the B07 meter measures the PCM. FFmpeg's own
   ebur128 filter is not in the decode-only build (docs/decisions/009), so this is the only
   path; it runs far faster than real time (see README for the numbers). */
import { spawn } from 'node:child_process';
import { setPriority } from 'node:os';
import { createLoudnessMeter } from '../../../shared/dsp/r128.js';

const CHUNK = 8192; /* frames handed to the meter at once */

/** @param {string} path @param {number} rate  the file's rate from the library; 0: unknown, resample to 48 kHz */
export const measureArgs = (path, rate) => [
  '-hide_banner', '-nostdin', '-nostats', '-loglevel', 'error',
  '-i', path, '-map', '0:a:0', '-vn', '-af', 'aformat=channel_layouts=mono|stereo', '-ac', '2',
  ...(rate ? [] : ['-ar', '48000']),
  '-f', 'f32le', '-c:a', 'pcm_f32le', '-',
];

/**
 * @typedef {object} Measured
 * @property {number} lufs       integrated loudness (-Infinity for silence)
 * @property {number} peak       sample peak, linear
 * @property {Float64Array} blocks  gating blocks, for the album value
 * @property {number} seconds    audio length
 */

/** Feeds interleaved stereo float32 bytes to a meter, keeping any partial frame. */
export function createFeeder(/** @type {number} */ sampleRate) {
  const meter = createLoudnessMeter({ sampleRate, channels: 2 });
  const L = new Float32Array(CHUNK);
  const R = new Float32Array(CHUNK);
  let n = 0;
  let peak = 0;
  let frames = 0;
  /** @type {Buffer} */
  let rest = Buffer.alloc(0);
  const flush = () => {
    if (n) meter.push([L.subarray(0, n), R.subarray(0, n)]);
    n = 0;
  };
  return {
    /** @param {Buffer} buf */
    push(buf) {
      const b = rest.length ? Buffer.concat([rest, buf]) : buf;
      const whole = b.length - (b.length % 8);
      const f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + whole));
      rest = Buffer.from(b.subarray(whole));
      for (let i = 0; i < f.length; i += 2) {
        const l = f[i], r = f[i + 1]; // prettier-ignore
        L[n] = l;
        R[n] = r;
        const a = Math.max(l < 0 ? -l : l, r < 0 ? -r : r);
        if (a > peak) peak = a;
        if (++n === CHUNK) flush();
      }
      frames += f.length / 2;
    },
    /** @returns {Measured} */
    done() {
      flush();
      return { lufs: meter.integrated(), peak, blocks: meter.blocks(), seconds: frames / sampleRate };
    },
  };
}

/**
 * @param {string} bin FFmpeg
 * @param {string} path
 * @param {{rate: number, lowPriority?: boolean}} o  rate: the file's sample rate (library; 0 unknown)
 * @returns {Promise<Measured>}
 */
export function measureFile(bin, path, o) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, measureArgs(path, o.rate), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    /* a background job: the music playing now must never wait for it */
    if (o.lowPriority !== false && p.pid) try { setPriority(p.pid, 19); } catch {} // prettier-ignore
    const feed = createFeeder(o.rate || 48000);
    let err = '';
    p.stdout.on('data', (b) => feed.push(b));
    p.stderr.on('data', (b) => (err = (err + b).slice(-2000)));
    p.on('error', reject);
    p.on('close', (code) => {
      const m = feed.done();
      if (code !== 0 && !m.seconds) reject(new Error(err.trim() || `ffmpeg exited ${code}`));
      else resolve(m);
    });
  });
}
