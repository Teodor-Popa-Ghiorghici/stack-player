#!/usr/bin/env node
/* `npm run listen [-- <suite> ...]`: runs the listen suites (default: all) against the
   app in test mode with a null audio sink, prints one table per suite and exits 1 when
   any row fails. "pending" rows are features that do not exist yet; "known" rows are
   tracked gaps of the current decode path (suites/index.mjs KNOWN). */
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './app.mjs';
import { SUITES, makeCtx } from './suites/index.mjs';
import { table } from './lib/table.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const names = wanted.length ? wanted : SUITES;
for (const n of names) if (!SUITES.includes(n)) throw new Error(`unknown suite ${n} (suites: ${SUITES.join(', ')})`);

/* B20: the native suite's ALSA tap lives in this HOME (stack-out only), on a real-time clock */
process.env.STACK_OUT_HOME ||= join(ROOT, 'artifacts', 'listen', 'alsa-home');
const { app, page, consoleErrors } = await launch({ env: { STACK_AUDIO_SINK: 'none', STACK_OUT_HOME: process.env.STACK_OUT_HOME, STACK_OUT_PACED: '1' } });
const ctx = makeCtx(ROOT, page);
let failed = 0;
/** @type {Record<string, unknown>} */
const report = {};
try {
  for (const name of names) {
    const t = performance.now();
    const suite = await import(`./suites/${name}.mjs`);
    const { cols, rows } = await suite.run(ctx);
    const bad = rows.filter((/** @type {any} */ r) => /^FAIL/.test(String(r.status)));
    failed += bad.length;
    report[name] = rows;
    console.log(`\nlisten ${name} (${((performance.now() - t) / 1000).toFixed(1)} s): ${bad.length ? `${bad.length} FAILED` : 'ok'}\n${table(cols, rows)}`);
  }
} finally {
  await app.close();
}
mkdirSync(ctx.artifacts, { recursive: true });
writeFileSync(join(ctx.artifacts, 'report.json'), JSON.stringify(report, null, 1));
if (consoleErrors.length) console.log(`\nrenderer console errors:\n${consoleErrors.join('\n')}`);
process.exit(failed ? 1 : 0);
