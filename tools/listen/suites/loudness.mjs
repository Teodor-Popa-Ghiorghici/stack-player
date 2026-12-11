/* L3 loudness, decode level: each loudness fixture decoded by the app measures within
   0.1 LU of its target and of the manifest, and the hot track keeps its +3 dBTP
   intersample peaks. Engine ReplayGain modes, limiter and clip indicator: pending (B12). */
import { join } from 'node:path';
import { renderSidecar } from '../render.mjs';
import { integratedLufs } from '../lib/loudness.mjs';
import { truePeakDb, peakDb } from '../lib/level.mjs';

export const COLS = ['file', 'target', 'LUFS', 'peak dBFS', 'true peak dBTP', 'status'];

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  const m = ctx.manifest('loudness');
  const e = ctx.manifest('edges');
  const rows = [];
  for (const t of m.tracks) {
    for (const file of t.files) {
      const r = await renderSidecar(ctx.page, join(ctx.fixtures, 'loudness', file));
      if ('error' in r) {
        rows.push({ file, target: t.target, status: ctx.known(`loudness:${file}`, ['unsupported']) });
        continue;
      }
      const l = integratedLufs(r);
      const ok = Math.abs(l - t.target) < 0.1;
      rows.push({ file, target: t.target, LUFS: l, 'peak dBFS': peakDb(r.channels), 'true peak dBTP': truePeakDb(r.channels), status: ok ? 'pass' : ctx.known(`loudness:${file}`, [`${(l - t.target).toFixed(2)} LU off`]) });
    }
  }
  for (const file of e.hot.files) {
    const r = await renderSidecar(ctx.page, join(ctx.fixtures, 'edges', file));
    if ('error' in r) {
      rows.push({ file, status: ctx.known(`loudness:${file}`, ['unsupported']) });
      continue;
    }
    const tp = truePeakDb(r.channels);
    rows.push({ file, target: 'tp > +2.5', 'peak dBFS': peakDb(r.channels), 'true peak dBTP': tp, status: tp > 2.5 ? 'pass' : ctx.known(`loudness:${file}`, ['intersample peaks lost']) });
  }
  rows.push({ file: 'ReplayGain modes off/track/album/auto, limiter, clip indicator', status: 'pending (B12)' });
  return { cols: COLS, rows };
}
