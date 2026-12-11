import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveButton, hideButton, setButton, addButton, resizeSplit, showTab, resetButton, pressOf } from './edits.js';
import { whereIs, validate, nodeAt } from './doc.js';
import { preset } from './presets.js';

const rack = () => /** @type {import('./doc.js').LayoutDoc} */ (preset('hifi-rack'));

test('move the play button from the face to the chin, and within a bar', () => {
  const a = rack();
  const b = moveButton(a, 'play', 'chin', 1);
  assert.deepEqual(b.bars.chin.items, ['load', 'play', 'save', 'flat']);
  assert.ok(!b.bars.face.items.includes('play'));
  assert.ok(a.bars.face.items.includes('play'), 'input unchanged');
  assert.deepEqual(moveButton(b, 'load', 'chin', 3).bars.chin.items, ['play', 'save', 'load', 'flat']);
  assert.deepEqual(moveButton(b, 'flat', 'chin', 0).bars.chin.items, ['flat', 'load', 'play', 'save']);
  assert.deepEqual(validate(b), []);
});

test('the face dock takes only face buttons; unknown ids are refused', () => {
  assert.throws(() => moveButton(rack(), 'load', 'face'), /no place on the face/);
  assert.throws(() => moveButton(rack(), 'nope', 'chin'), /no button nope/);
  assert.throws(() => moveButton(rack(), 'play', 'nope'), /no toolbar nope/);
});

test('hide sends a button to the tray; add makes a new one', () => {
  const h = hideButton(rack(), 'stop');
  assert.equal(whereIs(h, 'stop'), null);
  const { doc, id } = addButton(h, 'player.seek-forward', 'chin', 0);
  assert.equal(id, 'b-player-seek-forward');
  assert.deepEqual(doc.bars.chin.items[0], id);
  assert.equal(addButton(doc, 'player.seek-forward', null).id, 'b-player-seek-forward-2');
  assert.equal(whereIs(addButton(doc, 'player.seek-forward', null).doc, 'b-player-seek-forward-2'), null);
});

test('setButton: command, right-click, sequence, look; empty goes back to the default', () => {
  const known = { commands: (/** @type {string} */ c) => c.startsWith('player.') };
  let d = setButton(rack(), 'play', { cmd: 'player.next', alt: 'player.stop', shape: 'round', fill: 'accent', texture: 'grain', icon: 'next', w: 60 }, known);
  assert.equal(d.buttons.play.cmd, 'player.next');
  assert.deepEqual(pressOf(d.buttons.play), ['player.next']);
  d = setButton(d, 'play', { seq: ['player.stop', 'player.next'] }, known);
  assert.deepEqual(pressOf(d.buttons.play), ['player.stop', 'player.next']);
  d = setButton(d, 'play', { seq: [], alt: '' }, known);
  assert.equal(d.buttons.play.seq, undefined);
  assert.equal(d.buttons.play.alt, undefined);
  assert.throws(() => setButton(d, 'play', { cmd: 'face.nope' }, known), /unknown command/);
  assert.throws(() => setButton(d, 'play', { cmd: '' }), /needs a command/);
  assert.throws(() => setButton(d, 'play', { shape: 'blob' }), /shape/);
  assert.throws(() => setButton(d, 'play', { slot: 'next' }), /slot is fixed/);
  assert.throws(() => setButton(d, 'play', { seq: Array(9).fill('player.next') }), /sequence/);
});

test('reset one button puts back what, how and where', () => {
  const p = rack();
  let d = moveButton(p, 'play', 'chin', 0);
  d = setButton(d, 'play', { cmd: 'player.next', icon: 'star' });
  d = hideButton(d, 'save');
  d = resetButton(d, p, 'play');
  assert.deepEqual(d.buttons.play, p.buttons.play);
  assert.deepEqual(d.bars.face.items, p.bars.face.items);
  d = resetButton(d, p, 'save');
  assert.deepEqual(d.bars.chin.items, ['load', 'save', 'flat']);
  const added = addButton(d, 'player.stop', 'chin').doc;
  assert.equal(resetButton(added, p, 'b-player-stop').buttons['b-player-stop'], undefined, 'not in the preset: removed');
});

test('resize a split and pick a tab', () => {
  const d = /** @type {any} */ (preset('minimal'));
  assert.throws(() => resizeSplit(d, [], 0, 0.25), /toolbar keeps its own size/);
  const s = /** @type {any} */ (resizeSplit(d, [0], 0, 0.25));
  assert.deepEqual(s.root.kids[0].sizes, [1.75, 1.25]);
  const tiny = /** @type {any} */ (resizeSplit(d, [0], 0, -5));
  assert.ok(tiny.root.kids[0].sizes[0] >= 0.24, 'a panel keeps a minimum');
  assert.equal(tiny.root.kids[0].sizes[0] + tiny.root.kids[0].sizes[1], 3);
  assert.throws(() => resizeSplit(d, [0], 5, 0.1), /no such border/);
  const b = /** @type {any} */ (preset('big-screen'));
  assert.equal(/** @type {any} */ (nodeAt(showTab(b, [0, 1], 2), [0, 1])).active, 2);
  assert.throws(() => showTab(b, [0], 0), /no such tab/);
});
