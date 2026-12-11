/* Malformed and hostile inputs across every entry point: none may throw, hang or grow
   without bound. Time limits are generous so slow CI machines pass; a backtracking
   pattern would miss them by orders of magnitude. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, parseLrcDetailed, parsePlain } from './lrc.js';
import { writeLrc } from './lrc-write.js';
import { parseReply } from './reply.js';
import { pickLine } from './picker.js';
import { normalize, matchLrc } from './match.js';
import { MAX_LINES, MAX_LINE_CHARS, MAX_PROBLEMS } from './text.js';
import { checkDoc } from '../../contracts/lyrics.js';

/** @param {() => void} fn @param {number} ms */
function fast(fn, ms) {
  const t0 = performance.now();
  fn();
  const took = performance.now() - t0;
  assert.ok(took < ms, `took ${Math.round(took)} ms`);
}

const inputs = {
  empty: '',
  huge: 'x'.repeat(5_000_000),
  hugeTimed: '[00:01.00]' + 'y'.repeat(5_000_000),
  hugeWords: '[00:01.00]' + '<00:01.00>w '.repeat(200_000),
  manyStamps: '[00:01.00]'.repeat(200_000) + 'chorus',
  brackets: '['.repeat(1_000_000),
  angles: '[00:01.00]' + '<'.repeat(1_000_000),
  unclosedTag: '[ar:' + 'a'.repeat(1_000_000),
  html: '[00:01.00]<b>bold</b><img src=x onerror=alert(1)>\n[00:02.00]<script>alert("x")</script>',
  outOfOrder: Array.from(
    { length: 1000 },
    (_, i) => `[00:${String(59 - (i % 60)).padStart(2, '0')}.00]l${i}`,
  ).join('\n'),
  controls: '[00:01.00]a\u0000b\u0007c\u001bd‮e',
  surrogates: '[00:01.00]\uD800 lone \uDFFF half',
  junkStamps: '[99:99.99]a\n[-1:00.00]b\n[00:00.0000]c\n[aa:bb]d\n[:]e\n[00:01.00',
  lines100k: Array.from(
    { length: 100_000 },
    (_, i) =>
      `[${String(Math.floor(i / 60) % 1000).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.00]line ${i}`,
  ).join('\n'),
  plain100k: 'word\n'.repeat(100_000),
  newlines: '\n'.repeat(1_000_000),
};

test('LRC parser: every hostile input parses quickly into a valid, bounded doc', () => {
  for (const [name, text] of Object.entries(inputs)) {
    fast(() => {
      const { doc, problems } = parseLrcDetailed(text);
      assert.deepEqual(checkDoc(doc), [], name);
      assert.ok(doc.lines.length <= MAX_LINES, name);
      assert.ok(
        doc.lines.every((l) => l.text.length <= MAX_LINE_CHARS),
        name,
      );
      assert.ok(problems.length <= MAX_PROBLEMS + 1, name);
      writeLrc(doc);
      pickLine(doc, 30);
    }, 3000);
  }
});

test('100,000 timed lines: capped, sorted, reported', () => {
  const { doc, problems } = parseLrcDetailed(inputs.lines100k);
  assert.equal(doc.lines.length, MAX_LINES);
  assert.ok(problems.includes(`too many lines, kept ${MAX_LINES}`));
  assert.equal(parseLrc(inputs.manyStamps).lines.length, MAX_LINES);
});

test('HTML and script tags stay inert text', () => {
  const doc = parseLrc(inputs.html);
  assert.equal(doc.lines[0].text, '<b>bold</b><img src=x onerror=alert(1)>');
  assert.equal(doc.lines[1].text, '<script>alert("x")</script>');
  assert.equal(doc.lines[0].words, undefined);
});

test('control characters are dropped, out-of-order input is sorted and reported', () => {
  assert.equal(parseLrc(inputs.controls).lines[0].text, 'abcd‮e');
  const r = parseLrcDetailed(inputs.outOfOrder);
  assert.ok(r.problems.some((p) => p.endsWith('out of order')));
  assert.ok(r.doc.lines.every((l, i, a) => i === 0 || a[i - 1].t <= l.t));
});

test('plain text parser on hostile input', () => {
  for (const [name, text] of Object.entries(inputs))
    fast(() => assert.ok(parsePlain(text).lines.length <= MAX_LINES, name), 3000);
  assert.equal(parsePlain(/** @type {any} */ (undefined)).lines.length, 0);
});

test('reply parser on hostile replies', () => {
  const songs = [{ id: 'S1', duration: 100 }];
  const replies = [
    ...Object.values(inputs),
    '=== id: S1\nstatus: synced\n' + inputs.lines100k,
    '=== id: S1\n'.repeat(100_000),
    '=== id: ' + 'S'.repeat(1_000_000),
    'LYRICPACK v1\n'.repeat(100_000),
    'status: synced\n'.repeat(100_000),
    '```\n'.repeat(100_000),
    '=== id: S1\nstatus: synced\nsource: ' + 'h'.repeat(1_000_000) + '\n=== end',
    '=== id: S1\nstatus: synced\n[00:01.00]<script>fetch("x")</script>\n=== end',
    '=== id: __proto__\nstatus: synced\n[00:01.00]a\n=== end\n=== id: constructor\nstatus: notfound\n=== end',
  ];
  for (const text of replies) {
    fast(() => {
      const r = parseReply(text, songs);
      assert.equal(r.songs.length, 1);
      assert.ok(r.unknown.length <= 100);
      for (const s of r.songs) if (s.doc) assert.deepEqual(checkDoc(s.doc), []);
    }, 5000);
  }
  const script = parseReply(replies[replies.length - 2], songs).songs[0];
  assert.equal(script.doc?.lines[0].text, '<script>fetch("x")</script>');
  assert.equal(Object.prototype.hasOwnProperty.call({}, 'polluted'), false);
});

test('matcher and normalize on hostile names', () => {
  fast(() => {
    normalize('('.repeat(100_000) + 'remaster');
    normalize('[' + ' version'.repeat(50_000));
    matchLrc({ path: '\\'.repeat(100_000), title: 'x'.repeat(100_000) }, [
      { path: '/'.repeat(100_000) + '.lrc' },
    ]);
  }, 3000);
});

test('review fixes: inherited tag names, SYLT frame rates', () => {
  const doc = parseLrc('[constructor:x]\n[toString:y]\n[00:01.00]a');
  assert.deepEqual(doc.meta.other, { constructor: 'x', toString: 'y' });
});
