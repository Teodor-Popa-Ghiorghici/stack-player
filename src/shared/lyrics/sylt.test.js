import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSylt } from './sylt.js';

/** @param {number} n */
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
/** @param {string} s @param {number} enc */
function str(s, enc) {
  if (enc === 0) return [...s].map((c) => c.charCodeAt(0)).concat(0);
  if (enc === 3) return [...new TextEncoder().encode(s), 0];
  const be = enc === 2;
  const out = enc === 1 ? [0xff, 0xfe] : [];
  for (const c of s) {
    const u = c.charCodeAt(0);
    out.push(...(be ? [u >> 8, u & 255] : [u & 255, u >> 8]));
  }
  return out.concat(0, 0);
}
/**
 * @param {number} enc
 * @param {[string, number][]} items
 * @param {number} [format]
 */
function frame(enc, items, format = 2) {
  const bytes = [
    enc,
    ...'eng'.split('').map((c) => c.charCodeAt(0)),
    format,
    1,
    ...str('desc', enc),
  ];
  for (const [text, t] of items) bytes.push(...str(text, enc), ...u32(t));
  return new Uint8Array(bytes);
}

test('one entry per line, every text encoding', () => {
  for (const enc of [0, 1, 2, 3]) {
    const { doc, problems } = parseSylt(
      frame(enc, [
        ['Hello', 1000],
        ['World', 2500],
      ]),
    );
    assert.deepEqual(problems, [], `enc ${enc}`);
    assert.equal(doc?.kind, 'synced');
    assert.deepEqual(doc?.meta, { lang: 'eng' });
    assert.deepEqual(doc?.lines, [
      { t: 1, text: 'Hello' },
      { t: 2.5, text: 'World' },
    ]);
  }
});

test('UTF-8 and UTF-16 keep non-Latin text', () => {
  const { doc } = parseSylt(frame(3, [['Привет мир', 500]]));
  assert.equal(doc?.lines[0].text, 'Привет мир');
  const { doc: d16 } = parseSylt(frame(1, [['日本語', 500]]));
  assert.equal(d16?.lines[0].text, '日本語');
});

test('syllable entries with newline markers become lines with words', () => {
  const { doc } = parseSylt(
    frame(3, [
      ['Wind ', 1000],
      ['the ', 1400],
      ['key', 1700],
      ['\nWatch ', 3000],
      ['it', 3500],
    ]),
  );
  assert.equal(doc?.lines.length, 2);
  assert.equal(doc?.lines[0].text, 'Wind the key');
  assert.deepEqual(
    doc?.lines[0].words?.map((w) => w.t),
    [1, 1.4, 1.7],
  );
  assert.equal(doc?.lines[1].text, 'Watch it');
});

test('MPEG frame stamps need a frame rate', () => {
  const f = frame(0, [['a', 100]], 1);
  assert.equal(parseSylt(f).doc, null);
  assert.equal(parseSylt(f, { framesPerSecond: 50 }).doc?.lines[0].t, 2);
});

test('broken frames report problems and never throw', () => {
  assert.deepEqual(parseSylt(new Uint8Array(2)).problems, ['frame too short']);
  assert.deepEqual(parseSylt(/** @type {any} */ ('nope')).problems, ['frame too short']);
  assert.deepEqual(parseSylt(new Uint8Array([9, 0, 0, 0, 2, 1, 0])).problems, [
    'unknown text encoding',
  ]);
  const cut = frame(0, [
    ['a', 1000],
    ['b', 2000],
  ]).slice(0, -2);
  const r = parseSylt(cut);
  assert.deepEqual(r.problems, ['frame cut off']);
  assert.equal(r.doc?.lines.length, 1);
  const unordered = parseSylt(
    frame(0, [
      ['b', 2000],
      ['a', 1000],
    ]),
  );
  assert.deepEqual(unordered.problems, ['timestamps out of order']);
  assert.deepEqual(
    unordered.doc?.lines.map((l) => l.text),
    ['a', 'b'],
  );
  /* random bytes, many sizes */
  let seed = 7;
  for (let n = 0; n < 300; n++) {
    const b = new Uint8Array(n * 3);
    for (let i = 0; i < b.length; i++)
      b[i] = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 255;
    if (b.length) b[0] = n % 4;
    if (b.length > 4) b[4] = 2;
    parseSylt(b);
  }
});

test('bad frame rates and control characters in syllables', () => {
  const f = frame(0, [['a', 100]], 1);
  for (const fps of [-50, 0, NaN, Infinity])
    assert.equal(parseSylt(f, { framesPerSecond: fps }).doc, null);
  const { doc } = parseSylt(
    frame(3, [
      ['yo\u001b ', 1000],
      ['hey', 1200],
      ['\nnext', 2000],
    ]),
  );
  assert.equal(doc?.lines[0].words?.[0].text, 'yo ');
});
