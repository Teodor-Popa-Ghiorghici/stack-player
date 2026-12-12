import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc, createFollow, lineWindow, estimateLine, seekTarget, isDuet, clampOffset, RESUME_MS } from './model.js';
import { pickLine } from '../../shared/lyrics/index.js';

test('toDoc: each source becomes the right state', () => {
  assert.equal(toDoc(null).state, 'none');
  assert.equal(toDoc({ source: 'none' }).state, 'none');
  const s = toDoc({ source: 'embedded-synced', synced: [{ ms: 3000, text: 'b' }, { ms: 1000, text: 'a' }] });
  assert.equal(s.state, 'synced');
  assert.deepEqual(s.doc.lines.map((l) => l.text), ['a', 'b']);
  const lrc = toDoc({ source: 'sidecar', file: '/m/x.lrc', lrc: '[offset:+250]\n[00:01.00]hi\n' });
  assert.equal(lrc.state, 'synced');
  assert.equal(lrc.offset, 0.25, 'the file offset is lifted into the slider');
  assert.equal(lrc.doc.offset, 0);
  assert.equal(lrc.file, '/m/x.lrc');
  const plain = toDoc({ source: 'embedded', plain: 'one\ntwo', offsetMs: -500 });
  assert.equal(plain.state, 'unsynced');
  assert.equal(plain.offset, -0.5);
  assert.equal(toDoc({ source: 'sidecar', lrc: '[ti:only tags]\n' }).state, 'none');
  assert.equal(toDoc({ source: 'store', lrc: 'just words\nno stamps' }).state, 'unsynced');
});

test('lifting the offset keeps the picker on the same line', () => {
  const text = '[offset:+500]\n[00:01.00]a\n[00:02.00]b\n';
  const r = toDoc({ source: 'sidecar', lrc: text });
  for (const pos of [0.4, 0.6, 1.4, 1.6, 2.5]) {
    assert.equal(pickLine(r.doc, pos, r.offset).index, pos + 0.5 >= 2 ? 1 : pos + 0.5 >= 1 ? 0 : -1, `at ${pos}`);
  }
});

test('follow pauses on scroll and resumes after 4 s or on Back to now', () => {
  const f = createFollow();
  assert.ok(f.on(0));
  f.scrolled(1000);
  assert.ok(!f.on(1000 + RESUME_MS - 1));
  assert.equal(f.left(1000), RESUME_MS);
  assert.ok(f.on(1000 + RESUME_MS));
  f.scrolled(2000);
  f.back();
  assert.ok(f.on(2001));
});

test('lineWindow covers the panel around the anchor and nothing more', () => {
  assert.deepEqual(lineWindow(0, 3, 600), { from: 0, to: 0 });
  const w = lineWindow(1000, 500, 600, 24);
  assert.ok(w.from <= 500 - 9 && w.to >= 500 + 17, JSON.stringify(w));
  assert.ok(w.to - w.from < 40, 'only visible lines exist');
  assert.deepEqual(lineWindow(5, -1, 600), { from: 0, to: 5 });
  assert.equal(lineWindow(1000, 999, 600).to, 1000);
});

test('estimateLine follows progress, skipping intro and outro', () => {
  assert.equal(estimateLine(0, 200, 11), 0);
  assert.equal(estimateLine(200, 200, 11), 10);
  assert.ok(Math.abs(estimateLine(100, 200, 11) - 5) < 1e-9);
  assert.equal(estimateLine(10, 0, 11), 0);
});

test('seekTarget lands inside the line whatever the offset', () => {
  const doc = toDoc({ source: 'x', lrc: '[00:10.00]a\n[00:20.00]b\n' }).doc;
  for (const off of [0, 0.75, -1.25]) {
    const s = /** @type {number} */ (seekTarget(doc, 1, off));
    assert.equal(pickLine(doc, s, off).index, 1, `offset ${off}`);
  }
  assert.equal(seekTarget(toDoc({ source: 'x', plain: 'a' }).doc, 0, 0), null);
});

test('duets and offset clamping', () => {
  assert.ok(isDuet(toDoc({ source: 'x', lrc: '[00:01.00]v1: a\n[00:02.00]v2: b\n' }).doc));
  assert.ok(isDuet(toDoc({ source: 'x', lrc: '[00:01.00]a\n[00:02.00]v2: b\n' }).doc));
  assert.ok(!isDuet(toDoc({ source: 'x', lrc: '[00:01.00]v1: a\n' }).doc));
  assert.ok(!isDuet(toDoc({ source: 'x', lrc: '[00:01.00]a\n' }).doc));
  assert.equal(clampOffset(0.123), 0.12);
  assert.equal(clampOffset(99), 30);
});
