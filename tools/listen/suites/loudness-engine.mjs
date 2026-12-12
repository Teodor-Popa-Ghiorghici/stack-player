/* L3 through the engine (B12): the loudness fixtures are added to the app's library, which
   reads the ReplayGain tags of the -rg files and measures the untagged ones in the
   background; each track then plays through the whole engine (worklet gain, headroom,
   chain at unity, limiter) and the tap's recording is measured.
   - track mode: the three tracks (-23, -14, -9 LUFS) land within 0.5 LU of each other
   - album mode: the in-album differences stay (within 0.5 LU of the sources')
   - hot fixture (+3 dBTP) with every EQ preset, BASS and LOUD on: <= -1 dBTP out, clip lamp dark */
import { join } from 'node:path';
import { recordTap } from '../app.mjs';
import { integratedLufs } from '../lib/loudness.mjs';
import { truePeakDb } from '../lib/level.mjs';

const UNITY = { vol: 1, eqOn: false, pre: 0, bal: 0, width: 1, speed: 1, room: 0, bassBoost: false, loud: false, mono: false, texture: 'off', ab: false };
const SPREAD = 0.5;
const CEILING = -1;

/** Plays a queue from `index` at `at` s and records `seconds`; the start (fade-in) is cut. @param {import('playwright').Page} page */
async function playRecord(page, /** @type {any[]} */ tracks, /** @type {number} */ index, /** @type {number} */ at, /** @type {number} */ seconds, /** @type {Record<string, unknown>} */ params) {
  await page.evaluate(
    async ({ tracks, index, at, params }) => {
      const e = /** @type {any} */ (window).__stack.engine;
      for (const [k, v] of Object.entries(params)) e.setParam(k === 'eq' ? 'eq' : 'amp', k, v);
      for (const [k, v] of Object.entries({ fade: false, auto: false, repeat: 0, shuffle: false })) e.setParam('transport', k, v);
      await e.queue.set(tracks, index);
      if (at) e.seek(at);
      await new Promise((r) => setTimeout(r, 150));
      await e.play();
    },
    { tracks, index, at, params },
  );
  const rec = await recordTap(page, seconds + 0.4);
  await page.evaluate(() => /** @type {any} */ (window).__stack.engine.pause());
  let s = 0;
  while (s < rec.channels[0].length && Math.abs(rec.channels[0][s]) < 1e-6) s++;
  s += Math.round(0.3 * rec.sampleRate);
  return { sampleRate: rec.sampleRate, channels: rec.channels.map((c) => c.subarray(s)) };
}

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  const page = ctx.page;
  const m = ctx.manifest('loudness');
  const dir = join(ctx.fixtures, 'loudness');
  /* the library: tags read, untagged files measured by the background scan */
  const lib = await page.evaluate(async (dir) => {
    const l = /** @type {any} */ (window).stack.library;
    await l.call('addRoot', dir);
    await l.call('scan');
    const t0 = performance.now();
    const r = await l.call('r128Scan');
    const ms = performance.now() - t0;
    const items = (await l.call('tracks', { limit: 500 })).items;
    return { items, scan: r, ms };
  }, dir);
  /** @type {Record<string, unknown>[]} */
  const rows = [{ case: 'background R128 scan', detail: `${lib.scan.done} untagged files in ${Math.round(lib.ms)} ms`, status: lib.scan.total >= 6 ? 'pass' : ctx.known('loudness:scan', [`scanned ${lib.scan.total}`]) }];
  const byFile = new Map(lib.items.map((/** @type {any} */ t) => [t.path.replace(/\\/g, '/').split('/').pop(), t]));
  const sets = [
    { name: 'FLAC, tags', suffix: '-rg.flac' },
    { name: 'FLAC, measured', suffix: '.flac' },
    { name: 'MP3, tags', suffix: '-rg.mp3' },
    { name: 'MP3, measured', suffix: '.mp3' },
  ];
  for (const set of sets) {
    const tracks = m.tracks.map((/** @type {any} */ t) => byFile.get(`${t.name}${set.suffix}`));
    if (tracks.some((t) => !t || !t.gain)) {
      rows.push({ case: set.name, status: ctx.known(`loudness:${set.name}`, ['no gain in the library']) });
      continue;
    }
    for (const mode of ['track', 'album']) {
      await page.evaluate((mode) => /** @type {any} */ (window).__stack.settings.set('loudness.mode', mode), mode);
      const lufs = [];
      for (let i = 0; i < tracks.length; i++) lufs.push(integratedLufs(await playRecord(page, tracks, i, 2, 3, UNITY)));
      const src = m.tracks.map((/** @type {any} */ t) => t.lufs);
      const problems = [];
      let detail;
      if (mode === 'track') {
        const spread = Math.max(...lufs) - Math.min(...lufs);
        detail = `spread ${spread.toFixed(2)} LU`;
        if (!(spread < SPREAD)) problems.push(`${detail} (max ${SPREAD})`);
      } else {
        const err = Math.max(...lufs.map((l, i) => Math.abs(l - lufs[0] - (src[i] - src[0]))));
        detail = `in-album difference kept within ${err.toFixed(2)} LU`;
        if (!(err < SPREAD)) problems.push(detail);
      }
      rows.push({ case: `${set.name}, ${mode} mode`, LUFS: lufs.map((l) => l.toFixed(2)).join(' / '), detail, status: problems.length ? ctx.known(`loudness:${set.name}:${mode}`, problems) : 'pass' });
    }
  }
  /* the hot track with every preset at full boost: the limiter holds, the clip lamp stays dark */
  await page.evaluate(() => /** @type {any} */ (window).__stack.settings.set('loudness.mode', 'auto'));
  const hot = [{ id: 'hot', path: join(ctx.fixtures, 'edges', 'hot.flac'), title: 'hot', artist: '', album: '', duration: 6 }];
  for (let n = 1; n <= 9; n++) {
    const eq = await page.evaluate(async (n) => {
      const h = /** @type {any} */ (window).__stack;
      await h.run(`face.eq-preset-${n}`);
      h.loudness.resetMeter();
      return h.state().face.eq;
    }, n);
    const rec = await playRecord(page, hot, 0, 0, 4, { ...UNITY, eqOn: true, eq, bassBoost: true, loud: true });
    const meter = await page.evaluate(() => /** @type {any} */ (window).__stack.loudness.meter());
    const tp = truePeakDb(rec.channels);
    const problems = [];
    if (!(tp <= CEILING + 0.05)) problems.push(`true peak ${tp.toFixed(2)} dBTP`);
    if (meter.clips) problems.push(`clip lamp lit (${meter.clips} samples)`);
    rows.push({ case: `hot, preset ${n} + BASS + LOUD`, 'dBTP out': tp.toFixed(2), detail: `limiter ${meter.maxReduction.toFixed(1)} dB`, status: problems.length ? ctx.known(`loudness:hot:${n}`, problems) : 'pass' });
  }
  /* the limiter alone (no headroom, TRIM +12 on top), then without it: the lamp must light */
  for (const limiter of [true, false]) {
    const eq = await page.evaluate(async (limiter) => {
      const h = /** @type {any} */ (window).__stack;
      h.settings.set('loudness.headroom', false);
      h.settings.set('loudness.limiter', limiter);
      await h.run('face.eq-preset-8');
      return h.state().face.eq;
    }, limiter);
    await page.evaluate(() => /** @type {any} */ (window).__stack.loudness.resetMeter());
    const rec = await playRecord(page, hot, 0, 0, 4, { ...UNITY, pre: 12, eqOn: true, eq, bassBoost: true, loud: true });
    const m = await page.evaluate(() => /** @type {any} */ (window).__stack.loudness.meter());
    const tp = truePeakDb(rec.channels);
    const problems = [];
    if (limiter && !(tp <= CEILING + 0.05)) problems.push(`true peak ${tp.toFixed(2)} dBTP`);
    if (limiter && m.clips) problems.push(`clip lamp lit (${m.clips} samples)`);
    if (!limiter && !m.clips) problems.push('clip lamp dark while the output clips');
    rows.push({ case: `hot, preset 8 + BASS + LOUD + TRIM +12, no headroom, limiter ${limiter ? 'on' : 'off (control)'}`, 'dBTP out': tp.toFixed(2), detail: `limiter ${m.maxReduction.toFixed(1)} dB, ${m.clips} clipped samples`, status: problems.length ? ctx.known(`loudness:limiter:${limiter}`, problems) : 'pass' });
  }
  await page.evaluate(() => {
    const s = /** @type {any} */ (window).__stack.settings;
    s.set('loudness.headroom', true);
    s.set('loudness.limiter', true);
  });
  return rows;
}
