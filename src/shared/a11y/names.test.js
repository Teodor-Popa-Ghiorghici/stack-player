import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buttonName } from './names.js';

test('symbols give way to the command; words the command holds are not said twice', () => {
  assert.equal(buttonName('|<<', 'Previous disc'), 'Previous disc');
  assert.equal(buttonName('>', 'Play or pause'), 'Play or pause');
  assert.equal(buttonName('LOAD', 'Load files into the tray'), 'Load files into the tray');
  assert.equal(buttonName('EQ', 'Flatten the EQ'), 'Flatten the EQ');
  /* whole words only: "FLAT" is not a word of "Flatten" */
  assert.equal(buttonName('FLAT', 'Flatten the EQ'), 'FLAT, Flatten the EQ');
  assert.equal(buttonName('AUTO', 'Autoplay the next disc'), 'AUTO, Autoplay the next disc');
});

test('a word of the user\'s own comes first, so speech control finds it', () => {
  assert.equal(buttonName('GO', 'Play or pause'), 'GO, Play or pause');
  assert.equal(buttonName('Încărcă', 'Load files'), 'Încărcă, Load files');
  assert.equal(buttonName('LOAD', ''), 'LOAD');
});
