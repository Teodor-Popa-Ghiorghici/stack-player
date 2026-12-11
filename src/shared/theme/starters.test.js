/* The starter themes in themes/: each valid, canonical (what the editor would write), named
   in every language, and readable: every text pair at 4.5:1, High Contrast at 7:1. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTheme } from './schema.js';
import { serializeTheme, resolveTheme } from './resolve.js';
import { contrastWarnings } from './contrast.js';
import { PATTERNS } from './tokens.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ids = JSON.parse(readFileSync(join(ROOT, 'themes', 'index.json'), 'utf8')).themes;

test('nine starters, Holytron Rack first and empty (the defaults)', () => {
  assert.deepEqual(ids, ['holytron-rack', 'studio-dark', 'paper-light', 'turntable-lounge', 'cassette-deck', 'glass', 'phosphor-terminal', 'sixteen-colours', 'high-contrast']);
  const h = JSON.parse(readFileSync(join(ROOT, 'themes', 'holytron-rack', 'theme.json'), 'utf8'));
  assert.equal(h.tokens, undefined);
  assert.equal(h.textures, undefined);
});

for (const id of ids)
  test(`starter ${id}: valid, canonical, named, readable`, () => {
    const text = readFileSync(join(ROOT, 'themes', id, 'theme.json'), 'utf8');
    const v = validateTheme(text);
    assert.ok(v.ok, JSON.stringify(v.errors));
    assert.equal(v.theme?.id, id);
    assert.equal(serializeTheme(/** @type {any} */ (v.theme)), text);
    for (const lang of ['en', 'ro'])
      assert.ok(JSON.parse(readFileSync(join(ROOT, 'locales', lang, 'theme.json'), 'utf8')).starter[id], `${lang} name`);
    const w = contrastWarnings(resolveTheme(/** @type {any} */ (v.theme)).tokens, id === 'high-contrast' ? 7 : 4.5);
    assert.deepEqual(w, []);
    for (const t of Object.values(v.theme?.textures || {})) if (t.kind === 'pattern') assert.ok(PATTERNS.includes(t.pattern));
  });
