/* L4 through the engine (B17): the sweep plays through the whole engine (worklet, EQ stage,
   chain at unity, limiter) and the tap records it.
   - EQ bypassed: the recording nulls against the decoded sweep (bit-perfect bypass)
   - three AutoEq files: the measured response (EQ'd recording over the bypassed one, in
     1/3 octaves, 20 Hz to 20 kHz) matches the B07 filter run offline on the same input
     within 0.2 dB, at 44.1 and 48 kHz
   - polarity (both) nulls against the inverted input; stages() reports the EQ as it is */
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { encodeWav } from '../lib/wav.mjs';
import { renderSidecar } from '../render.mjs';
import { magnitudeResponse, bandCentres } from '../lib/response.mjs';
import { findLag } from '../lib/nulltest.mjs';
import { toDb } from '../lib/level.mjs';
import { spectrum, nextPow2 } from '../lib/fft.mjs';
import { createChain, coefficients, coefsDb } from '../../../src/shared/dsp/biquad.js';

export const COLS = ['case', 'rate', 'vs curve dB', 'vs filter dB', 'detail', 'status'];
const TOL = 0.2;
const NULL_DB = -140;
const FILES = ['autoeq-iem.txt', 'autoeq-open-back.txt', 'apo-handmade.txt'];
const UNITY = { vol: 1, eqOn: false, pre: 0, bal: 0, width: 1, speed: 1, room: 0, bassBoost: false, loud: false, mono: false, texture: 'off', ab: false };

/**
 * Plays `path` from the start with the tap already running, then `tail` (silence, gapless,
 * so the context keeps running past the sweep's end and the filters ring out into it).
 * @param {import('playwright').Page} page @param {string} path @param {string} tail @param {number} seconds
 */
async function record(page, path, tail, seconds) {
  return page.evaluate(
    async ({ path, tail, seconds, unity }) => {
      const h = /** @type {any} */ (window).__stack;
      const e = h.engine;
      for (const [k, v] of Object.entries(unity)) e.setParam('amp', k, v);
      for (const [k, v] of Object.entries({ fade: false, auto: true, repeat: 0, shuffle: false })) e.setParam('transport', k, v);
      const tr = (/** @type {string} */ p) => ({ id: `eq-${Math.random()}`, path: p, title: 'sweep', artist: '', album: '', duration: 0 });
      await e.queue.set([tr(path), tr(tail)], 0);
      await new Promise((r) => setTimeout(r, 200));
      await h.tap.start({ seconds });
      await e.play();
      const rec = await h.tap.stop();
      e.pause();
      const enc = (/** @type {Float32Array} */ a) => {
        const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        let bin = '';
        for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
        return btoa(bin);
      };
      return { sampleRate: rec.sampleRate, channels: rec.channels.map(enc), plan: h.eq.eq.plan(), stages: e.stages() };
    },
    { path, tail, seconds, unity: UNITY },
  ).then((r) => ({ ...r, channels: r.channels.map((/** @type {string} */ s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice(); }) })); // prettier-ignore
}

/**
 * The B07 curve as a third-octave reading of this input would show it: the curve's power
 * at every FFT bin, weighted by the input's power there, summed over each band (the same
 * bins and edges as magnitudeResponse). A narrow AutoEq peak is then compared fairly.
 * @param {Float32Array} input @param {any} p plan @param {number} rate @param {number[]} fs @param {number} len
 */
function curveBands(input, p, rate, fs, len) {
  const n = nextPow2(len);
  const X = spectrum(input, n);
  const cs = p.bands.filter((/** @type {any} */ b) => b.on !== false).map((/** @type {any} */ b) => coefficients(b, rate));
  const g = 20 * Math.log10(p.gain);
  const bin = rate / n;
  return fs.map((f) => {
    const lo = Math.max(1, Math.floor((f * 2 ** (-1 / 6)) / bin));
    const hi = Math.min(n / 2, Math.ceil((f * 2 ** (1 / 6)) / bin));
    let py = 0;
    let px = 0;
    for (let k = lo; k <= hi; k++) {
      const w = X.re[k] ** 2 + X.im[k] ** 2;
      let db = g;
      for (const c of cs) db += coefsDb(c, k * bin, rate);
      py += w * 10 ** (db / 10);
      px += w;
    }
    return 10 * Math.log10(py / px);
  });
}

/** @param {import('playwright').Page} page @param {Record<string, unknown>} values */
const set = (page, values) =>
  page.evaluate((v) => {
    const s = /** @type {any} */ (window).__stack.settings;
    for (const [k, x] of Object.entries(v)) s.set(k, x);
  }, values);

/**
 * Worst sample difference between the recording and ref * sign, lined up, from `skip`
 * frames into ref (the play declick shapes the start; the sweep's own fade-in is 50 ms).
 * @param {Float32Array[]} rec @param {Float32Array[]} ref
 */
function worstNull(rec, ref, sign = 1, skip = 8192) {
  let s = 0;
  while (s < rec[0].length && rec[0][s] === 0 && rec[1][s] === 0) s++;
  s += 2048;
  const a = rec.map((c) => c.subarray(s));
  /* ref[i + lag] lines up with a[i] */
  const from = findLag(a[0], ref[0].map((v) => v * sign), 8192);
  let worst = 0;
  let n = 0;
  let where = 0;
  for (let c = 0; c < 2; c++)
    for (let i = 0; i < a[c].length && from + i < ref[c].length; i++) {
      if (from + i < skip) continue;
      const d = Math.abs(a[c][i] - sign * ref[c][from + i]);
      if (d > worst) (worst = d), (where = from + i);
      n++;
    }
  return { db: n ? toDb(worst) : Infinity, frames: n / 2 };
}

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  const page = ctx.page;
  const m = ctx.manifest('sweeps');
  /** @type {Record<string, unknown>[]} */
  const rows = [];
  const before = await page.evaluate(() => ({ ...(/** @type {any} */ (window).__stack.settings.get('eq.profiles')) }));
  try {
    for (const rate of [44100, 48000]) {
      const f = m.files.find((/** @type {any} */ x) => x.kind === 'sweep' && x.sampleRate === rate && x.bitDepth === 24);
      const path = join(ctx.fixtures, 'sweeps', f.file);
      const seconds = f.seconds + 1;
      mkdirSync(ctx.artifacts, { recursive: true });
      const tail = join(ctx.artifacts, `silence-${rate}.wav`);
      writeFileSync(tail, encodeWav({ sampleRate: rate, channels: [new Float32Array(rate * 3), new Float32Array(rate * 3)] }));
      await set(page, { 'eq.on': false, 'eq.crossfeed': 0, 'eq.swap': false, 'eq.invert': 'none' });
      /* a throwaway play first: gains another suite left ramping (headroom, knobs) only
         settle while the context runs */
      await record(page, path, tail, 1.5);
      const flat = await record(page, path, tail, seconds);
      const decoded = await renderSidecar(page, path);
      if ('error' in decoded) {
        rows.push({ case: 'EQ bypassed: null against the decoded input', rate, status: `FAIL decode: ${decoded.error}` });
        continue;
      }
      const nul = worstNull(flat.channels, decoded.channels);
      const eqStages = flat.stages.filter((/** @type {any} */ s) => ['peq', 'peq-preamp', 'eq', 'compare', 'crossfeed', 'swap', 'polarity'].includes(s.id));
      const honest = eqStages.length === 7 && eqStages.every((/** @type {any} */ s) => !s.active && s.bitPerfect);
      rows.push({ case: 'EQ bypassed: null against the decoded input', rate, detail: `worst ${nul.db.toFixed(1)} dB over ${nul.frames} frames; stages ${honest ? 'all bypassed, bit-perfect' : 'WRONG'}`, status: nul.db <= NULL_DB && nul.frames > rate * 3 && honest ? 'pass' : ctx.known(`eq:null:${rate}`, [`residual ${nul.db.toFixed(1)} dB`, ...(honest ? [] : ['stages'])]) });

      for (const file of FILES) {
        const text = readFileSync(new URL(`../../../src/shared/dsp/testdata/${file}`, import.meta.url), 'utf8');
        await page.evaluate(async (a) => /** @type {any} */ (window).__stack.run('eq.import', a), { text, name: file });
        const rec = await record(page, path, tail, seconds);
        const p = rec.plan;
        /* the B07 filter, offline, on the same (bypassed) input */
        const off = Float32Array.from(flat.channels[0], (v) => v * p.gain);
        createChain(p.bands, rate).process(off);
        const fs = bandCentres(20, 20000);
        const meas = magnitudeResponse(flat.channels[0], rec.channels[0], rate, fs);
        const ref = magnitudeResponse(flat.channels[0], off, rate, fs);
        const dev = Math.max(...meas.map((b, i) => Math.abs(b.db - ref[i].db)));
        const want = curveBands(flat.channels[0], p, rate, fs, Math.max(flat.channels[0].length, rec.channels[0].length));
        const devCurve = Math.max(...meas.map((b, i) => Math.abs(b.db - want[i])));
        /* sample by sample too: the engine's output against the offline filter */
        const same = worstNull(rec.channels, [off, off]);
        const at = meas.reduce((w, b, i) => (Math.abs(b.db - ref[i].db) > Math.abs(meas[w].db - ref[w].db) ? i : w), 0);
        const st = rec.stages.find((/** @type {any} */ s) => s.id === 'peq');
        const ok = dev <= TOL && devCurve <= TOL && st?.active && !st.bitPerfect;
        rows.push({ case: `AutoEq ${file} (${p.bands.length} bands, preamp ${toDb(p.gain).toFixed(2)} dB)`, rate, 'vs curve dB': devCurve.toPrecision(2), 'vs filter dB': dev.toPrecision(2), detail: `${meas.length} third-octave bands 20 Hz-20 kHz (worst vs filter at ${Math.round(meas[at].f)} Hz); samples vs offline filter ${same.db.toFixed(1)} dB`, status: ok ? 'pass' : ctx.known(`eq:${file}:${rate}`, [`${Math.max(dev, devCurve).toFixed(3)} dB`, ...(st?.active ? [] : ['stage not reported'])]) });
      }

      await set(page, { 'eq.on': false, 'eq.invert': 'both' });
      const inv = await record(page, path, tail, seconds);
      const ni = worstNull(inv.channels, decoded.channels, -1);
      const pst = inv.stages.find((/** @type {any} */ s) => s.id === 'polarity');
      rows.push({ case: 'polarity inverted (both): null against the inverted input', rate, detail: `worst ${ni.db.toFixed(1)} dB`, status: ni.db <= NULL_DB && pst?.active && !pst.bitPerfect ? 'pass' : ctx.known(`eq:invert:${rate}`, [`residual ${ni.db.toFixed(1)} dB`]) });
    }
  } finally {
    await set(page, { 'eq.on': true, 'eq.invert': 'none', 'eq.profile': '', 'eq.profiles': before });
  }
  return { cols: COLS, rows };
}
