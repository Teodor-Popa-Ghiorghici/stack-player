/* L4 DSP response, decode level: every sweep decoded by the app has a flat magnitude
   response against the generated sweep (within 0.2 dB, 20 Hz to 20 kHz). With no DSP
   in the path this is the "EQ bypassed" baseline. The parametric EQ, AutoEq and polarity
   through the engine are the eq suite (B17); width, mono and balance are still pending. */
import { join } from 'node:path';
import { renderSidecar } from '../render.mjs';
import { magnitudeResponse, bandCentres } from '../lib/response.mjs';
import { logSweep } from '../../fixtures/lib/signals.mjs';

export const COLS = ['file', 'bands', 'max dev dB', 'status'];

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  const m = ctx.manifest('sweeps');
  const rows = [];
  for (const f of m.files.filter((/** @type {any} */ x) => x.kind === 'sweep')) {
    const r = await renderSidecar(ctx.page, join(ctx.fixtures, 'sweeps', f.file));
    if ('error' in r) {
      rows.push({ file: f.file, status: ctx.known(`dsp:${f.file}`, ['unsupported']) });
      continue;
    }
    const input = logSweep(f.sampleRate, f.seconds).channels[0];
    const resp = magnitudeResponse(input, r.channels[0], f.sampleRate, bandCentres(20, Math.min(20000, f.sampleRate * 0.4)));
    const dev = Math.max(...resp.map((b) => Math.abs(b.db)));
    rows.push({ file: f.file, bands: resp.length, 'max dev dB': dev, status: dev <= 0.2 ? 'pass' : ctx.known(`dsp:${f.file}`, [`${dev.toFixed(2)} dB`]) });
  }
  rows.push({ file: 'width, mono, balance through the engine (EQ, AutoEq, polarity: suite eq)', status: 'pending' });
  return { cols: COLS, rows };
}
