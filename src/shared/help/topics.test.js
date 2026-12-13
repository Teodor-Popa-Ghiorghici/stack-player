import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOPICS, helpKeys, shortcutGroups } from './topics.js';

const LOC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'locales');

/** @param {any} tree @param {string} [pre] @returns {string[]} */
const flat = (tree, pre = '') => Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [pre + k] : flat(v, `${pre}${k}.`)));

for (const lang of readdirSync(LOC)) {
  test(`${lang}: help.json holds every topic key and nothing else under topic.`, () => {
    const have = flat(JSON.parse(readFileSync(join(LOC, lang, 'help.json'), 'utf8'))).filter((k) => k.startsWith('topic.'));
    assert.deepEqual([...have].sort(), [...helpKeys()].sort());
  });
}

test('topic ids are unique', () => assert.equal(new Set(TOPICS.map((t) => t.id)).size, TOPICS.length));

test('shortcuts group by area, skip hidden and keyless commands, fall back to the id', () => {
  const g = shortcutGroups(
    [
      { id: 'player.toggle', labelKey: 'a:x', keys: ['Space'] },
      { id: 'player.volume', labelKey: 'a:y', keys: [], hidden: false },
      { id: 'library.find', labelKey: 'a:z', keys: ['Ctrl+F', '/'] },
      { id: 'dialog.secret', labelKey: 'a:h', keys: ['X'], hidden: true },
    ],
    (k) => (k === 'a:x' ? 'Play / pause' : null),
  );
  assert.deepEqual(g.map((x) => x.area), ['library', 'player']);
  assert.deepEqual(g[0].rows, [{ id: 'library.find', label: 'library.find', keys: ['Ctrl+F', '/'] }]);
  assert.deepEqual(g[1].rows, [{ id: 'player.toggle', label: 'Play / pause', keys: ['Space'] }]);
});
