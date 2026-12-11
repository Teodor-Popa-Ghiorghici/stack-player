#!/usr/bin/env node
/* `npm run observe -- <scenario> [options]`: drive the app headless and leave
   screenshots, logs, timings and a report in artifacts/observe/<run>/. See README.md. */
import { relative } from 'node:path';
import { parseObserveArgs, USAGE } from './lib/args.mjs';
import { runObserve, ROOT } from './lib/runner.mjs';

/* bare `npm run observe` (the nightly job) means the tour */
const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
if (!argv.some((a) => !a.startsWith('-'))) argv.unshift('tour');
let args;
try {
  args = parseObserveArgs(argv);
} catch (e) {
  console.error(String(/** @type {any} */ (e)?.message || e));
  process.exit(2);
}
const r = await runObserve(args);
console.log(r.report);
console.log(`observe: ${r.pass ? 'PASS' : 'FAIL'}, artifacts in ${relative(ROOT, r.dir) || r.dir}`);
process.exit(r.pass ? 0 : 1);
