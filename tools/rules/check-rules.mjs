#!/usr/bin/env node
/* `npm run check:rules`: project rules that a linter does not know. Exit 1 on errors.
   STACK_RULES_STRICT=1 (from gate G4) turns warnings into errors. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFile } from './rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIRS = ['src', 'electron', 'tools', 'tests', 'locales', 'themes'];
const SKIP = new Set(['node_modules', 'dist', 'artifacts', 'fixtures', '.git']);
const strict = process.env.STACK_RULES_STRICT === '1';

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  /** @type {string[]} */
  let out = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(walk(p));
    else out.push(p);
  }
  return out;
}

let errors = 0;
let warns = 0;
for (const d of DIRS) {
  let files;
  try {
    files = walk(join(ROOT, d));
  } catch {
    continue;
  }
  for (const f of files) {
    const rel = relative(ROOT, f).split(sep).join('/');
    for (const x of checkFile(rel, readFileSync(f, 'utf8'))) {
      const level = strict ? 'error' : x.level;
      if (level === 'error') errors++;
      else warns++;
      console.log(`${level === 'error' ? 'ERROR' : 'warn '} ${rel}:${x.line} [${x.rule}] ${x.msg}`);
    }
  }
}
console.log(`check:rules: ${errors} error(s), ${warns} warning(s)${strict ? ' (strict)' : ''}`);
process.exit(errors ? 1 : 0);
