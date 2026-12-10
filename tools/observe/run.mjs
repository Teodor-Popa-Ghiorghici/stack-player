#!/usr/bin/env node
/* `npm run observe -- <scenario> [options]`: drive the app headless and leave
   screenshots, logs, timings and a report in artifacts/observe/<run>/. See README.md. */
import { relative } from 'node:path';
import { parseObserveArgs, USAGE } from './lib/args.mjs';
import { runObserve, ROOT } from './lib/runner.mjs';

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h') || !argv.length) {
  console.log(USAGE);
  process.exit(argv.length ? 0 : 2);
}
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
