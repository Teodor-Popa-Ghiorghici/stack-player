import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, validate, whereIs, shownBars, treePanels, nodeAt } from './doc.js';
import { FACE_SLOTS } from './slots.js';
import { preset, PRESET_IDS } from './presets.js';

test('every preset is a valid document with each face button once', () => {
  assert.equal(PRESET_IDS.length, 8);
  for (const id of PRESET_IDS) {
    const d = /** @type {any} */ (preset(id));
    assert.deepEqual(validate(d), [], id);
    for (const s of Object.keys(FACE_SLOTS)) assert.ok(whereIs(d, s), `${id}: ${s} placed`);
  }
});

test('Hi-Fi Rack keeps every face button in its slot and the chin in the chin', () => {
  const d = /** @type {any} */ (preset('hifi-rack'));
  assert.deepEqual(d.bars.face.items, Object.keys(FACE_SLOTS));
  assert.deepEqual(d.bars.chin.items, ['load', 'save', 'flat']);
  assert.deepEqual(shownBars(d), ['face', 'chin']);
  assert.deepEqual(treePanels(d.root), ['rack']);
});

test('normalize keeps a named but unplaced face button hidden', () => {
  const d = normalize(/** @type {any} */ ({ v: 1, id: 'x', root: { k: 'panel', panel: 'rack' }, bars: {}, buttons: { play: { cmd: 'player.next' } } }));
  assert.equal(whereIs(d, 'play'), null);
  assert.equal(d.buttons.play.cmd, 'player.next');
  assert.equal(d.buttons.play.slot, 'play');
  assert.ok(whereIs(d, 'stop'));
});

test('validate names what is wrong', () => {
  const d = /** @type {any} */ (preset('minimal'));
  const bad = JSON.parse(JSON.stringify(d));
  bad.root.kids[0].kids[0].panel = 'nope';
  bad.bars.face.items.push('load');
  bad.buttons.play.shape = 'blob';
  bad.bars.main.items.push('play');
  const errs = validate(bad);
  assert.ok(errs.some((e) => /panel nope/.test(e)));
  assert.ok(errs.some((e) => /no slot on the face/.test(e)));
  assert.ok(errs.some((e) => /shape blob/.test(e)));
  assert.ok(errs.some((e) => /placed twice/.test(e)));
  assert.deepEqual(validate(d, { commands: (c) => c !== 'player.next' }).filter((e) => /unknown command/.test(e)), ['button next: unknown command player.next']);
  assert.deepEqual(validate(null), ['not an object']);
});

test('nodeAt follows a path', () => {
  const d = /** @type {any} */ (preset('big-screen'));
  assert.equal(nodeAt(d, [0, 1])?.k, 'tabs');
  assert.equal(/** @type {any} */ (nodeAt(d, [0, 1, 2])).panel, 'library');
  assert.equal(nodeAt(d, [9]), undefined);
});
