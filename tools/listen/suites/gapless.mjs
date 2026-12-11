/* L2 gapless, decode level: the three tracks of each format, decoded by the app's decode
   path and joined, must be exactly as long as the continuous source. Lossless: no click
   and no silence at the joins, and a null below -140 dBFS against the source. Lossy:
   each track nulls within -90 dBFS against the reference decoder (encoder error at the
   cuts is the codec's, not the player's). Playback through the engine's queue with the
   tap, crossfade and smart crossfade need B09: pending. */
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { renderLegacy, renderFfmpeg } from '../render.mjs';
import { nullTest } from '../lib/nulltest.mjs';
import { checkJoins } from '../lib/gaps.mjs';
import { decodeWav } from '../lib/wav.mjs';

export const COLS = ['format', 'frames', 'source frames', 'join 1', 'join 2', 'residual dB', 'status'];

/** @param {Float32Array[][]} parts */
const concat = (parts) =>
  parts[0].map((_, c) => {
    const out = new Float32Array(parts.reduce((n, p) => n + p[c].length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p[c], o);
      o += p[c].length;
    }
    return out;
  });

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  const m = ctx.manifest('gapless');
  const reference = decodeWav(readFileSync(join(ctx.fixtures, 'gapless', m.reference)));
  const rows = [];
  for (const [name, f] of Object.entries(m.formats)) {
    const parts = [];
    let error = '';
    let worst = -Infinity;
    for (const file of f.files) {
      const path = join(ctx.fixtures, 'gapless', file);
      const r = await renderLegacy(ctx.page, path);
      if ('error' in r) {
        error = r.error;
        break;
      }
      parts.push(r.channels);
      if (!f.lossless) worst = Math.max(worst, nullTest(r.channels, (await renderFfmpeg(path)).channels).residualDb);
    }
    if (error) {
      rows.push({ format: name, status: ctx.known(`gapless:${name}`, 'unsupported') });
      continue;
    }
    const joined = concat(parts);
    const expected = Math.round((m.frames * f.sampleRate) / m.sampleRate);
    const lens = parts.map((p) => p[0].length);
    const problems = [];
    /* a resampling encoder (Opus is 48 kHz only) may round each track by one sample */
    const slack = f.sampleRate === m.sampleRate ? 0 : f.files.length;
    if (Math.abs(joined[0].length - expected) > slack) problems.push(`length ${joined[0].length - expected}`);
    /** @type {Record<string, unknown>} */
    const row = { format: name, frames: joined[0].length, 'source frames': expected };
    if (f.lossless) {
      const j = checkJoins(joined, [lens[0], lens[0] + lens[1]]);
      j.forEach((x, i) => {
        row[`join ${i + 1}`] = x.ok ? 'clean' : 'BAD';
        if (!x.ok) problems.push(`join ${i + 1}: silence ${x.silence}, clicks ${x.clicks}`);
      });
      worst = nullTest(joined, reference.channels).residualDb;
      if (!(worst < -140)) problems.push(`residual ${worst.toFixed(1)} dB`);
    } else if (!(worst < -90)) problems.push(`residual ${worst.toFixed(1)} dB vs reference decoder`);
    row['residual dB'] = worst;
    row.status = problems.length ? ctx.known(`gapless:${name}`, `FAIL ${problems.join('; ')}`) : 'pass';
    rows.push(row);
  }
  rows.push({ format: 'engine queue + tap, crossfade, smart crossfade', status: 'pending (B09)' });
  return { cols: COLS, rows };
}
