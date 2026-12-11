/* One observe run: launch, run the scenario's steps, then write every artifact and the
   verdict. Fails on a failing step, an unknown console error or a changed screenshot. */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchObserved } from '../../../tests/e2e/helpers/observed.mjs';
import { loadScenario, expandSteps, stepLabel } from './scenario.mjs';
import { runStep, commandIds } from './steps.mjs';
import { checkKnown, splitErrors, uniq } from './known.mjs';
import { writeLogs, compareBaselines } from './outputs.mjs';
import { renderReport } from './report.mjs';
import { makeSheet } from '../sheet/sheet.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** @param {Date} d */
const stamp = (d) =>
  d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15) +
  `-${String(d.getMilliseconds()).padStart(3, '0')}`;

/** @param {import('./args.mjs').ObserveArgs} a */
export async function runObserve(a) {
  const sc = await loadScenario(a.scenario);
  const platform = process.platform === 'win32' ? 'windows' : process.platform;
  const dir = resolve(
    a.out || join(ROOT, 'artifacts', 'observe', `${sc.name}-${stamp(new Date())}`),
  );
  mkdirSync(dir, { recursive: true });
  const known = checkKnown(
    JSON.parse(readFileSync(a.known || join(ROOT, 'tools', 'observe', 'known.json'), 'utf8')),
  );

  const run = await launchObserved({
    settings: a.set,
    size: a.size,
    args: [...(a.library ? [resolve(a.library)] : []), ...(a.scale ? [`--force-device-scale-factor=${a.scale}`] : [])],
  });
  /** @type {import('./steps.mjs').StepCtx} */
  const ctx = { app: run.app, page: run.page, dir, shots: [], closed: false };
  /** @type {import('./report.mjs').StepResult[]} */
  const results = [];
  /** @type {any} */
  let perf = {};
  try {
    const steps = expandSteps(sc, { commandIds: await commandIds(run.page) });
    for (const [i, step] of steps.entries()) {
      const t = performance.now();
      /* waiting for the effect of a command that was skipped would only burn the timeout */
      const prevSkipped = results.at(-1)?.status === 'skip';
      const o =
        step.optional && step.wait !== undefined && prevSkipped
          ? /** @type {const} */ ({ status: 'skip', note: 'previous step skipped' })
          : await runStep(step, ctx);
      results.push({
        n: i + 1,
        label: stepLabel(step),
        ms: Math.round(performance.now() - t),
        ...o,
      });
    }
    if (!ctx.closed) {
      perf = await run.page.evaluate(() => /** @type {any} */ (window).__stack.perf());
      await run.page.waitForTimeout(150); /* late console messages */
    }
  } finally {
    if (!ctx.closed) await run.app.close().catch(() => {});
  }

  writeFileSync(
    join(dir, 'perf.json'),
    JSON.stringify({ launchToReadyMs: run.launchToReadyMs, ...perf }, null, 2),
  );
  const logErrors = writeLogs(dir, run.logFile, run.console);
  const { unknown, tolerated } = splitErrors(uniq([...run.errors, ...logErrors]), known);
  const baseDir = join(resolve(a.baselines || join(ROOT, 'tests', 'baselines')), platform, sc.name);
  const failedSteps = results.filter((r) => r.status === 'fail');
  /* a broken run must never become the baseline */
  const healthy = !failedSteps.length && !unknown.length;
  const diffs = compareBaselines(dir, ctx.shots, baseDir, {
    update: a.updateBaselines && healthy,
    threshold: a.threshold,
  });
  let pass = healthy && !diffs.some((d) => d.status === 'changed');

  /** @type {string | null} */
  let sheet = null;
  if (a.sheet && ctx.shots.length) {
    const flags = new Map(
      diffs.filter((d) => d.status === 'changed').map((d) => [d.name, 'changed']),
    );
    sheet = makeSheet(
      dir,
      `${sc.name} · ${platform} · ${pass ? 'PASS' : 'FAIL'}`,
      ctx.shots.map((s) => ({ file: `${s}.png`, caption: s, flag: flags.get(s) })),
    );
    /* the sheet is what a reviewer opens: a run without one has not done its job */
    if (!sheet) {
      pass = false;
      results.push({
        n: results.length + 1,
        label: 'contact sheet',
        status: 'fail',
        ms: 0,
        note: 'could not be rendered (see stderr)',
      });
    }
  }
  const report = renderReport({
    scenario: sc.name,
    platform,
    pass,
    steps: results,
    errors: unknown,
    tolerated,
    diffs,
    sheet: sheet && existsSync(sheet) ? 'contact-sheet.png' : null,
    coldStartMs: run.launchToReadyMs,
  });
  writeFileSync(join(dir, 'report.md'), report);
  return { pass, dir, report, unknown, diffs, results, sheet };
}
