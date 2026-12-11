import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyHistory, record, undo, redo, LIMIT } from './history.js';

test('undo and redo walk back and forth; a new edit forgets the undone', () => {
  let h = emptyHistory();
  let now = 'a';
  h = record(h, now); now = 'b';
  h = record(h, now); now = 'c';
  let r = /** @type {any} */ (undo(h, now));
  assert.equal(r.doc, 'b'); h = r.h; now = r.doc;
  r = undo(h, now); assert.equal(r.doc, 'a'); h = r.h; now = r.doc;
  assert.equal(undo(h, now), null);
  r = redo(h, now); assert.equal(r.doc, 'b'); h = r.h; now = r.doc;
  h = record(h, now); now = 'x';
  assert.equal(redo(h, now), null);
  assert.equal(/** @type {any} */ (undo(h, now)).doc, 'b');
});

test('the history is capped', () => {
  let h = emptyHistory();
  for (let i = 0; i < LIMIT + 20; i++) h = record(h, i);
  assert.equal(h.past.length, LIMIT);
  assert.equal(h.past[0], 20);
});
