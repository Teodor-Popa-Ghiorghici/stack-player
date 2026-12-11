#!/usr/bin/env node
/* `npm run perf [-- --library <folder>] [--idle 10] [--strict]`: launch the app, run every
   probe, write artifacts/perf/<run>/perf.json and print the budget table. Values may miss
   budgets until B23; --strict makes a miss fail the run. */
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchObserved } from '../../tests/e2e/helpers/observed.mjs';
import { ROOT } from '../observe/lib/runner.mjs';
import { evaluate, renderTable } from './lib/budgets.mjs';
import { pickCommand } from '../observe/lib/scenario.mjs';
import { commandIds } from '../observe/lib/steps.mjs';
import * as P from './probes.mjs';

const { values: o } = parseArgs({
  options: {
    library: { type: 'string' },
    idle: { type: 'string', default: '10' },
    out: { type: 'string' },
    strict: { type: 'boolean', default: false },
  },
});
const idle = Number(o.idle);
const dir = resolve(
  o.out ||
    join(ROOT, 'artifacts', 'perf', new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)),
);
mkdirSync(dir, { recursive: true });

const r = await launchObserved({
  args: o.library ? [resolve(o.library)] : [],
  size: { width: 1280, height: 720 },
});
/** @type {Record<string, import('./lib/budgets.mjs').Probe>} */
const results = {};
/** @param {string} id @param {() => Promise<import('./lib/budgets.mjs').Probe>} f */
const probe = async (id, f) => {
  try {
    results[id] = await f();
  } catch (e) {
    results[id] = {
      value: null,
      note: `error: ${String(/** @type {any} */ (e)?.message || e).split('\n')[0]}`,
    };
  }
};
try {
  const marks = (await r.page.evaluate(() => /** @type {any} */ (window).__stack.perf())).marks;
  results.coldStart = {
    value: r.launchToReadyMs,
    note: `launch to __stack.ready; renderer mark stack:ready at ${Math.round(marks['stack:ready'] || 0)} ms`,
  };
  await probe('search', () => P.search(r.page));
  await probe('scrollFps', () => P.scrollFps(r.page));
  await probe('playToAudio', () => P.playToAudio(r.page));
  await probe('nextGap', () => P.nextGap(r.page));
  await probe('seekToAudio', () => P.seekToAudio(r.page));
  await probe('memory', () => P.memory(r.page, r.app));
  /* idle means paused: a toggle-only engine (B02) is toggled only when it is playing */
  const playing = await r.page.evaluate(
    () => /** @type {any} */ (window).__stack.state().engine === 'playing',
  );
  const pause = pickCommand(
    playing ? [...P.PAUSE, 'player.toggle'] : P.PAUSE,
    await commandIds(r.page),
  );
  if (pause) await r.page.evaluate((c) => /** @type {any} */ (window).__stack.run(c), pause);
  /* B09: idle is the steady paused state; the meters fall and the audio context goes to
     sleep in the first second or so after a pause */
  await r.page.waitForTimeout(2000);
  await probe('idleCpu', () => P.idleCpu(r.app, idle));
} finally {
  await r.app.close().catch(() => {});
}

const rows = evaluate(results);
const table = renderTable(rows);
writeFileSync(
  join(dir, 'perf.json'),
  JSON.stringify({ platform: process.platform, rows }, null, 2),
);
writeFileSync(join(dir, 'table.md'), table + '\n');
console.log(table);
const missed = rows.filter((x) => x.status === 'miss').length;
console.log(
  `perf: ${missed} over budget, ${rows.filter((x) => x.status === 'n/a').length} not measurable yet; ${dir}`,
);
process.exit(o.strict && missed ? 1 : 0);
