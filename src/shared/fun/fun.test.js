import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tune, wav16, createSecret, SECRET, GAME_DISCS } from './chiptune.js';
import { blipFor, BLIPS } from './sounds.js';

test('game discs: five tunes, same seed same samples, valid WAV, never clipping', () => {
  assert.equal(GAME_DISCS.length, 5);
  const a = tune(2, 2), b = tune(2, 2), c = tune(3, 2); // prettier-ignore
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.ok(a.every((v) => Math.abs(v) <= 1));
  const w = wav16(a);
  assert.equal(new TextDecoder().decode(w.subarray(0, 4)), 'RIFF');
  assert.equal(w.length, 44 + a.length * 2);
});

test('secret word: only the five keys in a row', () => {
  const s = createSecret(SECRET);
  assert.deepEqual([...'xgamegames'].map(s), [false, false, false, false, false, false, false, false, false, true]);
  assert.equal([...'ggames'].map(s).pop(), true);
});

test('sounds: transport click, toggles by state, silence for the rest', () => {
  assert.equal(blipFor('player.toggle', true), BLIPS.click);
  assert.equal(blipFor('loudness.limiter', true), BLIPS.on);
  assert.equal(blipFor('loudness.limiter', false), BLIPS.off);
  assert.equal(blipFor('library.show'), BLIPS.tick);
  assert.equal(blipFor('library.dialog-submit'), null);
});
