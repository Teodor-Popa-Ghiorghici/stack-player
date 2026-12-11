import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseKeysFile,
  bind,
  resetOne,
  globalOf,
  globalList,
  emptyKeysFile,
  KEYS_VERSION,
} from './keysfile.js';

test('parse: garbage becomes an empty file, bad entries are dropped', () => {
  assert.deepEqual(parseKeysFile(null), emptyKeysFile());
  assert.deepEqual(parseKeysFile([1]), emptyKeysFile());
  const f = parseKeysFile({
    version: 1,
    keys: { 'player.toggle': ['k', 'nope', 'K'], BAD: ['A'], 'x.y': 'A' },
    global: { 'player.next': ['ctrl+alt+right'] },
  });
  assert.deepEqual(f.keys, { 'player.toggle': ['K'] });
  assert.deepEqual(f.global, { 'player.next': ['Ctrl+Alt+ArrowRight'] });
  assert.equal(f.version, KEYS_VERSION);
});

test('version 0 (a bare map) migrates', () => {
  assert.deepEqual(parseKeysFile({ 'player.toggle': ['K'] }).keys, { 'player.toggle': ['K'] });
});

test('bind, reset one, globals', () => {
  let f = bind(emptyKeysFile(), 'keys', 'player.toggle', ['K']);
  f = bind(f, 'global', 'player.toggle', []);
  assert.deepEqual(f.keys['player.toggle'], ['K']);
  assert.deepEqual(globalOf(f, 'player.toggle'), []);
  assert.deepEqual(globalOf(f, 'player.next'), ['MediaTrackNext']);
  const r = resetOne(f, 'player.toggle');
  assert.deepEqual(r.keys, {});
  assert.deepEqual(globalOf(r, 'player.toggle'), ['MediaPlayPause']);
  assert.deepEqual(f.keys['player.toggle'], ['K'], 'pure: the input is untouched');
  const l = globalList(r, (id) => id !== 'player.stop');
  assert.deepEqual(
    l.map((x) => x.id),
    ['player.next', 'player.prev', 'player.toggle'],
  );
});
