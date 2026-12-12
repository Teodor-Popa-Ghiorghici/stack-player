import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controlsOf, keyOf, signature, sliderKey, ORDER } from './controls.js';

const h = (k, id, x = 0, y = 0, w = 10, h = 10) => ({ k, id, x, y, w, h });

test('controls come in reading order of the rack, whatever order they were drawn in', () => {
  const cs = controlsOf([h('btn', 'scrub'), h('knob', 'vol'), h('row', 3, 0, 60), h('row', 1, 0, 40), h('btn', 'play'), h('btn', 'prev'), h('knob', 'eq0')]);
  assert.deepEqual(cs.map((c) => c.key), ['btn:prev', 'btn:play', 'row:1', 'row:3', 'knob:eq0', 'knob:vol', 'btn:scrub']);
});

test('one entry per control: the first drawn wins', () => {
  const cs = controlsOf([h('btn', 'play', 1), h('btn', 'play', 2)]);
  assert.equal(cs.length, 1);
  assert.equal(cs[0].x, 1);
});

test('an unknown control goes after the known ones, top to bottom', () => {
  const cs = controlsOf([h('btn', 'zz', 0, 50), h('btn', 'yy', 0, 10), h('btn', 'scrub')]);
  assert.deepEqual(cs.map((c) => c.id), ['scrub', 'yy', 'zz']);
});

test('shelf rows sit between sort and the EQ, folders and discs by height', () => {
  const cs = controlsOf([h('knob', 'eq0'), h('dir', 'Rock', 0, 30), h('back', 0, 0, 20), h('btn', 'sort')]);
  assert.deepEqual(cs.map(keyOf), ['btn:sort', 'back:0', 'dir:Rock', 'knob:eq0']);
  assert.ok(ORDER.includes('@rows'));
});

test('the signature changes when a control moves or appears, not otherwise', () => {
  const a = controlsOf([h('btn', 'play', 1, 1)]);
  assert.equal(signature(a), signature(controlsOf([h('btn', 'play', 1, 1)])));
  assert.notEqual(signature(a), signature(controlsOf([h('btn', 'play', 2, 1)])));
  assert.notEqual(signature(a), signature(controlsOf([h('btn', 'play', 1, 1), h('btn', 'stop')])));
});

test('slider keys: a step, a tenth, the ends; clamped; other keys are not slider keys', () => {
  const s = { value: 0, min: -12, max: 12, step: 0.5 };
  assert.equal(sliderKey('ArrowUp', s), 0.5);
  assert.equal(sliderKey('ArrowLeft', s), -0.5);
  assert.equal(sliderKey('PageUp', s), 2.5);
  assert.equal(sliderKey('Home', s), -12);
  assert.equal(sliderKey('End', s), 12);
  assert.equal(sliderKey('ArrowUp', { ...s, value: 12 }), 12);
  assert.equal(sliderKey('a', s), null);
  assert.equal(sliderKey('PageDown', { value: 0.5, min: 0, max: 1, step: 0.02 }), 0.4);
});
