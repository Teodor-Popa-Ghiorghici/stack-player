import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chordOf,
  normalizeChord,
  chordToAccelerator,
  isPlainChord,
  splitChord,
  keyOfCode,
} from './chord.js';

test('chords come from the physical key: digits, numpad, letters, layouts', () => {
  assert.equal(chordOf({ code: 'Digit1', key: '&' }), '1'); /* AZERTY: 1 needs Shift */
  assert.equal(chordOf({ code: 'Numpad9', key: '9' }), '9');
  assert.equal(chordOf({ code: 'KeyQ', key: 'a' }), 'Q');
  assert.equal(chordOf({ code: 'Space', key: ' ' }), 'Space');
  assert.equal(chordOf({ code: 'KeyK', key: 'k', ctrlKey: true }), 'Ctrl+K');
  assert.equal(
    chordOf({ code: 'ArrowRight', key: 'ArrowRight', shiftKey: true }),
    'Shift+ArrowRight',
  );
  assert.equal(chordOf({ code: 'Slash', key: '/' }), '/');
  assert.equal(
    chordOf({ code: 'KeyA', metaKey: true, altKey: true, ctrlKey: true, shiftKey: true }),
    'Ctrl+Alt+Shift+Meta+A',
  );
  assert.equal(chordOf({ code: 'ShiftLeft', key: 'Shift', shiftKey: true }), null);
  assert.equal(chordOf({ code: 'ControlLeft', key: 'Control', ctrlKey: true }), null);
  assert.equal(chordOf({ code: 'F5' }), 'F5');
  assert.equal(chordOf({ code: 'Lang1' }), null);
  assert.equal(chordOf({ key: 'n' }), 'N', 'no code: falls back to the key');
  assert.equal(chordOf({ key: ' ' }), 'Space');
  assert.equal(keyOfCode('NumpadEnter'), 'Enter');
});

test('hand-written chords normalize; nonsense is null', () => {
  assert.equal(normalizeChord('ctrl+k'), 'Ctrl+K');
  assert.equal(normalizeChord('Shift + Right'), 'Shift+ArrowRight');
  assert.equal(normalizeChord('shift+ctrl+meta+alt+x'), 'Ctrl+Alt+Shift+Meta+X');
  assert.equal(normalizeChord('Space'), 'Space');
  assert.equal(normalizeChord('Ctrl++'), 'Ctrl++');
  assert.equal(normalizeChord('1'), '1');
  assert.equal(normalizeChord('Ctrl'), null);
  assert.equal(normalizeChord('A+B'), null);
  assert.equal(normalizeChord('Banana'), null);
  assert.equal(normalizeChord(''), null);
  assert.equal(normalizeChord(/** @type {any} */ (3)), null);
});

test('accelerators for globalShortcut', () => {
  assert.equal(chordToAccelerator('Ctrl+Shift+ArrowUp'), 'Control+Shift+Up');
  assert.equal(chordToAccelerator('MediaTrackNext'), 'MediaNextTrack');
  assert.equal(chordToAccelerator('Meta+P'), 'Super+P');
  assert.equal(chordToAccelerator('Ctrl++'), 'Control+Plus');
});

test('plain chords belong to text fields', () => {
  assert.equal(isPlainChord('N'), true);
  assert.equal(isPlainChord('Shift+N'), true);
  assert.equal(isPlainChord('Ctrl+K'), false);
  assert.deepEqual(splitChord('Ctrl++'), { mods: ['Ctrl'], key: '+' });
});
