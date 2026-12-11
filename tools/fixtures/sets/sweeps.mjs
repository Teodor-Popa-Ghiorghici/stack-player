/* Log sweeps and impulses at 44.1, 48, 96 and 192 kHz, 16 and 24 bit, plain WAV
   (no codec in the way), for DSP response and decode-rate checks. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { logSweep, impulse } from '../lib/signals.mjs';
import { encodeWav } from '../../listen/lib/wav.mjs';

export const RATES = [44100, 48000, 96000, 192000];
export const DEPTHS = /** @type {const} */ ([16, 24]);

/** @param {string} dir */
export async function build(dir) {
  const files = [];
  for (const rate of RATES) {
    const sweep = logSweep(rate, 4);
    const imp = impulse(rate, 0.5);
    for (const bits of DEPTHS) {
      const fmt = bits === 16 ? 's16' : 's24';
      for (const [kind, a] of /** @type {const} */ ([['sweep', sweep], ['impulse', imp]])) {
        const file = `${kind}-${rate}-${bits}.wav`;
        writeFileSync(join(dir, file), encodeWav(a, fmt));
        files.push({ file, kind, sampleRate: rate, bitDepth: bits, seconds: a.channels[0].length / rate });
      }
    }
  }
  return { sweep: { from: 10, to: 'min(0.45 fs, 40 kHz)', dbfs: -6 }, files };
}
