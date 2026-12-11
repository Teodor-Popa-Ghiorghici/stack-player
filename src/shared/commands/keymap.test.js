import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKeymap, match, conflictsOf, holdersOf } from './keymap.js';

const CMDS = [
  { id: 'player.toggle', keys: ['Space'] },
  { id: 'player.next', keys: ['N'] },
  { id: 'face.eq-preset-1', keys: ['1'] },
  { id: 'app.quit', keys: ['ctrl+q'] },
];

test('defaults, normalized', () => {
  const km = buildKeymap(CMDS);
  assert.deepEqual(km.byId.get('app.quit'), ['Ctrl+Q']);
  assert.equal(match(km, 'Space'), 'player.toggle');
  assert.equal(match(km, 'Ctrl+Q'), 'app.quit');
  assert.equal(match(km, 'X'), null);
  assert.equal(match(km, null), null);
  assert.equal(km.conflicts.size, 0);
});

test('an override replaces the defaults; [] unbinds', () => {
  const km = buildKeymap(CMDS, { 'player.toggle': ['K'], 'player.next': [] });
  assert.equal(match(km, 'K'), 'player.toggle');
  assert.equal(match(km, 'Space'), null);
  assert.equal(match(km, 'N'), null);
  assert.ok(km.custom.has('player.toggle'));
});

test('a conflict is reported, and the user binding wins the key', () => {
  const km = buildKeymap(CMDS, { 'player.toggle': ['N'] });
  assert.deepEqual(km.conflicts.get('N'), ['player.toggle', 'player.next']);
  assert.equal(match(km, 'N'), 'player.toggle');
  assert.deepEqual(conflictsOf(km, 'player.next'), [{ chord: 'N', ids: ['player.toggle'] }]);
  assert.deepEqual(holdersOf(km, 'N', 'player.toggle'), ['player.next']);
});

test('inactive holders are passed over', () => {
  const km = buildKeymap(CMDS, { 'player.toggle': ['N'] });
  assert.equal(
    match(km, 'N', (id) => id !== 'player.toggle'),
    'player.next',
  );
  assert.equal(
    match(km, 'N', () => false),
    null,
  );
});

test('B10: the same key in two scopes is no conflict; within one scope, or unscoped, it is', () => {
  const km = buildKeymap([
    { id: 'face.a', keys: ['Space'], scope: 'face' },
    { id: 'library.a', keys: ['Space'], scope: 'library' },
    { id: 'library.b', keys: ['Enter'], scope: 'library' },
    { id: 'library.c', keys: ['Enter'], scope: 'library' },
    { id: 'app.x', keys: ['Tab'] },
    { id: 'library.t', keys: ['Tab'], scope: 'library' },
  ]);
  assert.equal(km.conflicts.has('Space'), false);
  assert.deepEqual(km.conflicts.get('Enter'), ['library.b', 'library.c']);
  assert.deepEqual(km.conflicts.get('Tab'), ['app.x', 'library.t']);
  assert.deepEqual(km.byChord.get('Space'), ['face.a', 'library.a']);
});
