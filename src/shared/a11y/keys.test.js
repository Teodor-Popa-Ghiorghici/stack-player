import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownsKey } from './keys.js';

const button = { tag: 'BUTTON', role: null };
const slider = { tag: 'DIV', role: 'slider' };
const canvas = { tag: 'CANVAS', role: null };

test('Tab moves focus unless the user asked for the gift\'s screen toggle', () => {
  assert.equal(ownsKey('Tab', canvas, 'focus'), true);
  assert.equal(ownsKey('Shift+Tab', null, 'focus'), true);
  assert.equal(ownsKey('Tab', button, 'screens'), false);
});

test('Space and Enter press a focused button, not the canvas or the page', () => {
  assert.equal(ownsKey('Space', button, 'focus'), true);
  assert.equal(ownsKey('Enter', { tag: 'DIV', role: 'switch' }, 'focus'), true);
  assert.equal(ownsKey('Space', canvas, 'focus'), false);
  assert.equal(ownsKey('Space', null, 'focus'), false);
  assert.equal(ownsKey('Space', { tag: 'DIV', role: 'option' }, 'focus'), false);
});

test('arrows and Home/End turn a focused slider; shortcuts with modifiers stay shortcuts', () => {
  assert.equal(ownsKey('ArrowUp', slider, 'focus'), true);
  assert.equal(ownsKey('End', slider, 'focus'), true);
  assert.equal(ownsKey('ArrowUp', button, 'focus'), false);
  assert.equal(ownsKey('Ctrl+K', button, 'focus'), false);
  assert.equal(ownsKey('Alt+ArrowUp', slider, 'focus'), false);
  assert.equal(ownsKey('N', button, 'focus'), false);
});
