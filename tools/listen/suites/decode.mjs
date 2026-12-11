/* L1 decode fidelity: every gapless-set format (track 1) and every sweep rate/depth,
   decoded by the app's decode path and by the ffmpeg reference, then null-tested.
   Lossless must null below -140 dBFS; lossy within -90 dBFS of the reference decoder. */
import { join } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { renderLegacy, renderFfmpeg, probe } from '../render.mjs';
import { nullTest } from '../lib/nulltest.mjs';
import { effectiveBitDepth } from '../lib/format.mjs';
import { encodeWav } from '../lib/wav.mjs';

export const COLS = ['file', 'rate', 'ch', 'bits', 'frames', 'source frames', 'residual dB', 'lag', 'status'];

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  const gl = ctx.manifest('gapless');
  const sw = ctx.manifest('sweeps');
  const files = [
    ...Object.entries(gl.formats).map(([k, f]) => ({
      file: `gapless/${f.files[0]}`,
      lossless: f.lossless,
      label: k,
      frames: Math.round((gl.cuts[0] * f.sampleRate) / gl.sampleRate),
    })),
    ...sw.files.map((/** @type {any} */ f) => ({ file: `sweeps/${f.file}`, lossless: true, label: f.file, frames: Math.round(f.seconds * f.sampleRate) })),
  ];
  const rows = [];
  for (const f of files) {
    const path = join(ctx.fixtures, f.file);
    const info = await probe(path);
    const ref = await renderFfmpeg(path);
    const got = await renderLegacy(ctx.page, path);
    if ('error' in got) {
      rows.push({ file: f.file, rate: info.sampleRate, ch: info.channels, status: ctx.known(`decode:${f.label}`, 'unsupported') });
      continue;
    }
    const n = nullTest(got.channels, ref.channels, { maxLag: f.lossless ? 0 : 4096 });
    const limit = f.lossless ? -140 : -90;
    const bits = effectiveBitDepth(got.channels);
    const problems = [];
    if (got.sampleRate !== info.sampleRate) problems.push(`rate ${got.sampleRate}`);
    if (got.channels.length !== info.channels) problems.push(`channels ${got.channels.length}`);
    /* the source length, not the reference decoder's: ffmpeg keeps AAC end padding;
       Opus is resampled to 48 kHz, so one sample of rounding is allowed */
    if (Math.abs(got.channels[0].length - f.frames) > (f.label === 'opus' ? 1 : 0)) problems.push(`frames ${got.channels[0].length} vs ${f.frames}`);
    if (n.lag !== 0) problems.push(`offset ${n.lag}`);
    if (f.lossless && info.bitDepth && bits !== 'float' && bits < info.bitDepth) problems.push(`bits ${bits}`);
    if (!(n.residualDb < limit)) problems.push(`residual ${n.residualDb.toFixed(1)} dB`);
    if (problems.length) {
      mkdirSync(ctx.artifacts, { recursive: true });
      writeFileSync(join(ctx.artifacts, `residual-${f.file.replace(/[/\\]/g, '_')}.wav`), encodeWav({ sampleRate: ref.sampleRate, channels: n.residual }, 'f32'));
    }
    rows.push({
      file: f.file,
      rate: got.sampleRate,
      ch: got.channels.length,
      bits,
      frames: got.channels[0].length,
      'source frames': f.frames,
      'residual dB': n.residualDb,
      lag: n.lag,
      status: problems.length ? ctx.known(`decode:${f.label}`, `FAIL ${problems.join(', ')}`) : 'pass',
    });
  }
  return { cols: COLS, rows };
}
