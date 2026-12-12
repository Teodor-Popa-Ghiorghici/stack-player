import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTap, tapLines } from './tap.js';
import { writeLrc } from '../lyrics/lrc-write.js';
import { parseLrc } from '../lyrics/lrc.js';

const TEXT = 'one fish\n\n[00:01.00]two fish\r\nred fish\n  blue fish  \n';

test('lines: blanks and stamps dropped, control characters removed', () => {
  assert.deepEqual(tapLines(TEXT).map((l) => l.text), ['one fish', 'two fish', 'red fish', 'blue fish']);
  assert.equal(tapLines('a\u0007b<script>').at(0)?.text, 'ab<script>');
});

test('line taps, undo, tap again from a line, nudge, doc', () => {
  const s = createTap(TEXT);
  [1.0004, 2.5, 4].forEach((t) => s.tap(t));
  assert.deepEqual(s.lines.map((l) => l.t), [1, 2.5, 4, null]);
  assert.equal(s.complete(), false);
  s.undo();
  assert.equal(s.lines[2].t, null);
  assert.equal(s.at.line, 2);
  s.tap(3.9);
  s.tap(5.2);
  assert.ok(s.complete());
  assert.equal(s.nudge(1, -0.05), 2.45);
  assert.equal(s.nudge(0, -5), 0, 'never before the start');
  s.from(2);
  assert.deepEqual(s.lines.map((l) => l.t), [0, 2.45, null, null]);
  s.tap(4.4);
  const doc = s.toDoc({ title: 'x' });
  assert.deepEqual(doc.lines.map((l) => [l.t, l.text]), [[0, 'one fish'], [2.45, 'two fish'], [4.4, 'red fish']]);
  assert.deepEqual(parseLrc(writeLrc(doc)).lines.map((l) => l.t), [0, 2.45, 4.4]);
});

test('word taps make enhanced LRC', () => {
  const s = createTap('a b\nc', { words: true });
  [1, 1.5, 3].forEach((t) => s.tap(t));
  assert.ok(s.complete());
  const doc = s.toDoc();
  assert.deepEqual(doc.lines[0].words, [{ t: 1, text: 'a ' }, { t: 1.5, text: 'b' }]);
  const back = parseLrc(writeLrc(doc));
  assert.deepEqual(back.lines[0].words?.map((w) => w.t), [1, 1.5]);
  s.undo();
  assert.equal(s.lines[1].t, null);
  s.setWords(false);
  assert.equal(s.tapped(), 0);
});
