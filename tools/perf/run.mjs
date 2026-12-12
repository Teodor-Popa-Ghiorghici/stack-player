#!/usr/bin/env node
/* `npm run perf [-- --runs 3 --strict --idle 8 --only play|scale]`: launch the app (the packaged
   one when STACK_EXE is set), run every probe, write artifacts/perf/<run>/perf.json and
   print the budget table. A probe passes inside its budget, is "tolerated" up to 20 % over
   it (CI noise) and fails beyond. --strict exits 1 if any run has a miss or a probe that
   could not measure; --runs N repeats the whole thing in fresh processes (B23: three runs
   in a row). */
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchObserved } from '../../tests/e2e/helpers/observed.mjs';
import { ROOT } from '../observe/lib/runner.mjs';
import { evaluate, renderTable } from './lib/budgets.mjs';
import { toneLibrary, scaleLibrary, SCALE_TRACKS } from './lib/material.mjs';
import * as P from './probes.mjs';
import * as C from './probes-cpu.mjs';
import * as S from './probes-scale.mjs';

const { values: o } = parseArgs({
  options: {
    idle: { type: 'string', default: '8' },
    out: { type: 'string' },
    runs: { type: 'string', default: '1' },
    only: { type: 'string', default: 'all' },
    strict: { type: 'boolean', default: false },
  },
});
const stampDir = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
const base = resolve(o.out || join(ROOT, 'artifacts', 'perf', stampDir));
/** @typedef {import('./lib/budgets.mjs').Probe} Probe */

/** @param {Record<string, Probe>} results @param {string} id @param {() => Promise<Probe>} f */
async function probe(results, id, f) {
  try {
    results[id] = await f();
  } catch (e) {
    results[id] = { value: null, note: `error: ${String(/** @type {any} */ (e)?.message || e).split('\n')[0]}` };
  }
}

/** The playback, start-up, memory and CPU probes on a small tone library. @param {Record<string, Probe>} results */
async function playPhase(results) {
  const r = await launchObserved({ args: [toneLibrary()], size: { width: 1280, height: 720 } });
  try {
    await probe(results, 'coldStart', () => P.coldStart(r.page, r.app));
    await probe(results, 'playToAudio', () => P.playToAudio(r.page));
    await probe(results, 'nextGap', () => P.nextGap(r.page));
    await probe(results, 'seekToAudio', () => P.seekToAudio(r.page));
    await probe(results, 'memory', () => P.memory(r.page, r.app));
    await probe(results, 'cpu', async () => {
      const at = await C.cpuStates(r.page, r.app, Number(o.idle));
      const s = C.summarise(at);
      results.idleCpu = s.idle;
      results.playCpu = s.playing;
      return { value: null };
    });
    delete results.cpu;
  } finally {
    await r.app.close().catch(() => {});
  }
}

/** Import, search and scroll on the 20,000-track library. @param {Record<string, Probe>} results */
async function scalePhase(results) {
  const folder = await scaleLibrary();
  const r = await launchObserved({ size: { width: 1280, height: 720 } });
  try {
    await probe(results, 'importTime', () => S.importTime(r.page, folder, SCALE_TRACKS));
    await probe(results, 'search', () => S.search(r.page));
    await probe(results, 'scrollFps', () => S.scrollFps(r.page));
  } finally {
    await r.app.close().catch(() => {});
  }
}

const runs = Math.max(1, Number(o.runs));
let failed = 0;
for (let i = 1; i <= runs; i++) {
  const dir = runs > 1 ? join(base, `run-${i}`) : base;
  mkdirSync(dir, { recursive: true });
  /** @type {Record<string, Probe>} */
  const results = {};
  if (o.only !== 'scale') await playPhase(results);
  if (o.only !== 'play') await scalePhase(results);
  const rows = evaluate(results).filter((x) => o.only === 'all' || x.note !== 'not measured');
  const table = renderTable(rows);
  writeFileSync(join(dir, 'perf.json'), JSON.stringify({ platform: process.platform, rows }, null, 2));
  writeFileSync(join(dir, 'table.md'), table + '\n');
  console.log(`\nperf run ${i} of ${runs}\n${table}`);
  const bad = rows.filter((x) => x.status === 'miss' || x.status === 'n/a');
  console.log(`perf run ${i}: ${bad.length ? `FAILED: ${bad.map((x) => x.id).join(', ')}` : 'ok'} (${rows.filter((x) => x.status === 'tolerated').length} inside the 20 % tolerance); ${dir}`);
  if (bad.length) failed++;
}
if (runs > 1) console.log(`perf: ${runs - failed} of ${runs} runs passed`);
process.exit(o.strict && failed ? 1 : 0);
