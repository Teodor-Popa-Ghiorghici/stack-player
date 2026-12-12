/* One file analysed (B26): our FFmpeg decodes it to float stereo (as the loudness scan
   does), and the pure meters measure the PCM: DR score, integrated loudness and range,
   true peak, and the averaged spectrum's cutoff (fake-lossless check). */
import { spawn } from 'node:child_process';
import { setPriority } from 'node:os';
import { measureArgs } from '../scan-r128/measure.js';
import { createLoudnessMeter } from '../../../shared/dsp/r128.js';
import { createTruePeakMeter, toDb } from '../../../shared/dsp/truepeak.js';
import { createDrMeter } from '../../../shared/analysis/dr.js';
import { createAverager, findCutoff, looksTranscoded } from '../../../shared/analysis/spectrum.js';

const CHUNK = 8192;

/** @typedef {{dr: number | null, peakDb: number | null, lufs: number, lra: number, truePeakDb: number,
 *   cutoffHz: number, cliff: boolean, transcoded: boolean, seconds: number, rate: number}} Analysis */

/** @param {number} rate */
export function createAnalyser(rate) {
  const lm = createLoudnessMeter({ sampleRate: rate, channels: 2 });
  const tp = createTruePeakMeter(2);
  const dr = createDrMeter({ sampleRate: rate });
  const spec = createAverager(4096);
  /* one spectrum frame per half second is plenty for an average */
  const every = Math.max(4096, Math.round(rate / 2));
  const L = new Float32Array(CHUNK), R = new Float32Array(CHUNK), M = new Float32Array(4096); // prettier-ignore
  let n = 0, frames = 0, since = 0, m = 0; // prettier-ignore
  /** @type {Buffer} */
  let rest = Buffer.alloc(0);
  const flush = () => {
    if (!n) return;
    const p = [L.subarray(0, n), R.subarray(0, n)];
    lm.push(p);
    tp.push(p);
    dr.push(p);
    n = 0;
  };
  return {
    /** @param {Buffer} buf interleaved stereo float32 */
    push(buf) {
      const b = rest.length ? Buffer.concat([rest, buf]) : buf;
      const whole = b.length - (b.length % 8);
      const f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + whole));
      rest = Buffer.from(b.subarray(whole));
      for (let i = 0; i < f.length; i += 2) {
        L[n] = f[i];
        R[n] = f[i + 1];
        if (since >= every) {
          M[m++] = (f[i] + f[i + 1]) / 2;
          if (m === 4096) (spec.push(M), (m = 0), (since = 0));
        } else since++;
        if (++n === CHUNK) flush();
      }
      frames += f.length / 2;
    },
    /** @returns {Analysis} */
    done() {
      flush();
      const d = dr.result();
      const cut = findCutoff(spec.db(), rate);
      return {
        dr: d ? d.dr : null, peakDb: d ? d.peakDb : null, lufs: lm.integrated(), lra: lm.range(),
        truePeakDb: toDb(tp.finish()), cutoffHz: cut.cutoffHz, cliff: cut.cliff,
        transcoded: looksTranscoded(cut, rate), seconds: frames / rate, rate,
      };
    },
  };
}

/** @param {string} bin @param {string} path @param {number} rate the file's rate (0: unknown, decoded at 48 kHz) @returns {Promise<Analysis>} */
export function analyseFile(bin, path, rate) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, measureArgs(path, rate), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    if (p.pid) try { setPriority(p.pid, 19); } catch {} // prettier-ignore
    const a = createAnalyser(rate || 48000);
    let err = '';
    p.stdout.on('data', (b) => a.push(b));
    p.stderr.on('data', (b) => (err = (err + b).slice(-2000)));
    p.on('error', reject);
    p.on('close', (code) => {
      const r = a.done();
      if (code !== 0 && !r.seconds) reject(new Error(err.trim() || `ffmpeg exited ${code}`));
      else resolve(r);
    });
  });
}
