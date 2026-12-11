/* Every shipped language has every English namespace and key, each message parses, and a
   translation reads the same arguments as English (a missing {count} would print wrong). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, argNames } from './icu.js';
import { formsToIcu } from './messages.js';
import { LANGUAGES } from './languages.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'locales');

/** @param {any} tree @param {string} [pre] @returns {Map<string, string>} */
function flat(tree, pre = '') {
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const [k, v] of Object.entries(tree)) {
    const key = pre ? `${pre}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else if (v && typeof v.other === 'string') out.set(key, formsToIcu(v));
    else for (const [kk, vv] of flat(v, key)) out.set(kk, vv);
  }
  return out;
}
/** @param {string} lang @param {string} ns */
const read = (lang, ns) => flat(JSON.parse(readFileSync(join(ROOT, lang, `${ns}.json`), 'utf8')));

const NS = readdirSync(join(ROOT, 'en')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const SHIPPED = LANGUAGES.filter((l) => !l.pseudo).map((l) => l.code);

test('every locale folder is a listed language', () => {
  assert.deepEqual(readdirSync(ROOT).sort(), [...SHIPPED].sort());
});

for (const lang of SHIPPED)
  test(`${lang}: all namespaces, keys and arguments of English; every message parses`, () => {
    for (const ns of NS) {
      const en = read('en', ns);
      const l = read(lang, ns);
      const missing = [...en.keys()].filter((k) => !l.has(k));
      const extra = [...l.keys()].filter((k) => !en.has(k));
      assert.deepEqual(missing, [], `${lang}/${ns}.json is missing keys`);
      assert.deepEqual(extra, [], `${lang}/${ns}.json has keys English does not`);
      for (const [k, src] of l) {
        const want = argNames(parse(/** @type {string} */ (en.get(k))));
        let got;
        assert.doesNotThrow(() => (got = argNames(parse(src))), `${lang}:${ns}:${k} does not parse`);
        assert.deepEqual(got, want, `${lang}:${ns}:${k} arguments`);
      }
    }
  });
