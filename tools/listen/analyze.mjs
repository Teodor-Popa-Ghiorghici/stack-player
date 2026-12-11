#!/usr/bin/env node
/* node tools/listen/analyze.mjs <file.wav> [--ref ref.wav] [--joins 441037,882653]
   [--max-lag 4096] [--json]
   Measures one WAV file (peak, true peak, RMS, LUFS, DC, clicks, gaps, null test, joins).
   Other formats: render them first with tools/listen/render.mjs. */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decodeWav } from './lib/wav.mjs';
import { analyze } from './lib/analyze.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ref: { type: 'string' },
    joins: { type: 'string' },
    'max-lag': { type: 'string' },
    json: { type: 'boolean' },
  },
});
if (!positionals[0]) {
  console.error('usage: analyze.mjs <file.wav> [--ref ref.wav] [--joins a,b] [--max-lag n] [--json]');
  process.exit(2);
}
const audio = decodeWav(readFileSync(positionals[0]));
const r = analyze(audio, {
  ref: values.ref ? decodeWav(readFileSync(values.ref)) : undefined,
  joins: values.joins ? values.joins.split(',').map(Number) : undefined,
  maxLag: values['max-lag'] ? Number(values['max-lag']) : 0,
});
if (values.json) console.log(JSON.stringify(r, null, 2));
else {
  const f = (/** @type {number} */ v) => (Number.isFinite(v) ? v.toFixed(2) : String(v));
  console.log(`${positionals[0]}
  format     ${r.sampleRate} Hz, ${r.channels} ch, ${r.bitDepth} bit, ${r.seconds.toFixed(3)} s
  peak       ${f(r.peakDb)} dBFS   true peak ${f(r.truePeakDb)} dBTP   RMS ${f(r.rmsDb)} dBFS
  loudness   ${f(r.lufs)} LUFS integrated, ${f(r.shortTermMaxLufs)} LUFS short-term max
  DC         ${r.dc.map((d) => d.toExponential(2)).join(', ')}
  clicks     ${r.clicks.length}${r.clicks.length ? ` (first at ${r.clicks[0].at})` : ''}
  gaps       ${r.gaps.length}${r.gaps.length ? ` (first at ${r.gaps[0].at}, ${r.gaps[0].length} samples)` : ''}`);
  if (r.joins) console.log(`  joins      ${r.joins.map((j) => `${j.at}:${j.ok ? 'ok' : `silence ${j.silence}, clicks ${j.clicks}`}`).join('  ')}`);
  if (r.null)
    console.log(`  null test  residual ${f(r.null.residualDb)} dBFS (peak ${f(r.null.peakResidualDb)}), gain ${f(r.null.gainDb)} dB, lag ${r.null.lag}`);
}
