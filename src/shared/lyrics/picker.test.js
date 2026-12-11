import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLine, GAP_SECONDS } from './picker.js';
import { parseLrc } from './lrc.js';

const doc = parseLrc(
  [
    '[00:08.00]first',
    '[00:10.00]second',
    '[00:12.00]<00:12.00>three <00:13.00>words <00:14.00>here<00:15.00>',
    '[00:25.00]after a gap',
    '[00:27.00]',
    '[00:40.00]after a break',
    '[00:41.00]last',
  ].join('\n'),
);

/** What the timestamps say, by brute force: last line with t <= pos + offsets. */
const expected = (/** @type {number} */ at) => {
  let i = -1;
  doc.lines.forEach((l, k) => {
    if (l.t <= at) i = k;
  });
  return i;
};

test('before the first line: a gap when it starts 5 s or later', () => {
  const p = pickLine(doc, 2);
  assert.equal(p.index, -1);
  assert.equal(p.active, false);
  assert.equal(p.gap, true);
  assert.equal(p.gapProgress, 0.25);
  assert.deepEqual(
    p.next.map((l) => l.text),
    ['first', 'second'],
  );
  assert.equal(p.changesAt, 8);
});

test('active line, progress and next lines', () => {
  const p = pickLine(doc, 9);
  assert.equal(p.index, 0);
  assert.equal(p.active, true);
  assert.equal(p.progress, 0.5);
  assert.deepEqual(
    p.next.map((l) => l.text),
    ['second', 'three words here'],
  );
  assert.equal(p.changesAt, 10);
});

test('word progress across one enhanced line', () => {
  const p = pickLine(doc, 13.5);
  assert.equal(p.index, 2);
  assert.deepEqual(p.words, [1, 0.5, 0]);
  assert.deepEqual(pickLine(doc, 14.5).words, [1, 1, 0.5]);
});

test('a known word end followed by 5 s or more of silence is a gap', () => {
  const p = pickLine(doc, 16);
  assert.equal(p.index, 2);
  assert.equal(p.active, false);
  assert.equal(p.gap, true);
  assert.equal(p.gapProgress, 0.1);
});

test('empty break lines: no line lit; dots only when the break is long', () => {
  const p = pickLine(doc, 30);
  assert.equal(p.index, 4);
  assert.equal(p.active, false);
  assert.equal(p.gap, true);
  const short = parseLrc('[00:01.00]a\n[00:02.00]\n[00:04.00]b');
  const s = pickLine(short, 3);
  assert.equal(s.active, false);
  assert.equal(s.gap, false);
});

test('offsets: the doc offset and the user offset both show lyrics sooner when positive', () => {
  assert.equal(pickLine(doc, 9.6, 0.5).index, 1);
  const shifted = { ...doc, offset: 0.5 };
  assert.equal(pickLine(shifted, 9.6).index, 1);
  assert.equal(pickLine(shifted, 9.6).changesAt, 11.5);
  assert.equal(pickLine(doc, 10.2, -0.5).index, 0);
});

test('unsynced, empty and odd positions return nothing lit and never throw', () => {
  assert.equal(pickLine(parseLrc('just text'), 5).index, -1);
  assert.equal(pickLine({ kind: 'synced', lines: [], meta: {} }, 5).index, -1);
  for (const pos of [NaN, -Infinity, Infinity, -5, 1e12]) {
    const p = pickLine(doc, pos);
    assert.ok(p.index >= -1 && p.index < doc.lines.length);
  }
  assert.equal(pickLine(doc, 1e6).index, doc.lines.length - 1);
});

test('follows the timestamps across seek, pause and 0.5x / 2x speed', () => {
  /* a simulated audio clock: each step is a wall-clock tick of 1/60 s and an action */
  const plan = [
    { until: 3, rate: 1 },
    { seek: 11.9 },
    { until: 5, rate: 2 },
    { until: 6, rate: 0 },
    { seek: 0 },
    { until: 10, rate: 0.5 },
    { seek: 39.99 },
    { until: 12, rate: 1 },
    { seek: 9.999 },
    { until: 14, rate: 2 },
  ];
  let wall = 0;
  let pos = 0;
  let checks = 0;
  for (const step of plan) {
    if ('seek' in step) {
      pos = step.seek ?? 0;
      assert.equal(pickLine(doc, pos).index, expected(pos), `after seek to ${pos}`);
      continue;
    }
    while (wall < (step.until ?? 0)) {
      wall += 1 / 60;
      pos += (step.rate ?? 1) / 60;
      for (const offset of [0, 0.3, -0.3]) {
        const p = pickLine(doc, pos, offset);
        assert.equal(p.index, expected(pos + offset), `pos ${pos} offset ${offset}`);
        if (p.active) assert.equal(p.line, doc.lines[p.index]);
        if (p.changesAt !== Infinity) assert.ok(p.changesAt > pos, 'next change is ahead');
        checks++;
      }
    }
  }
  assert.ok(checks > 2000);
});

test('O(log n): 100,000 lines answer as fast as ten', () => {
  const lines = Array.from({ length: 100000 }, (_, i) => ({ t: i * 0.5, text: `l${i}` }));
  const big = /** @type {import('../../contracts/lyrics.js').LyricDoc} */ ({
    kind: 'synced',
    lines,
    meta: {},
  });
  const t0 = performance.now();
  for (let i = 0; i < 100000; i++) {
    const pos = (i * 7919) % 50000;
    const p = pickLine(big, pos);
    if (p.index !== Math.floor(pos / 0.5)) assert.fail(`pos ${pos} gave ${p.index}`);
  }
  assert.ok(performance.now() - t0 < 1000, 'well under 10 µs per pick');
  assert.equal(GAP_SECONDS, 5);
});
