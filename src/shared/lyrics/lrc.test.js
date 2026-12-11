import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseLrc, parseLrcDetailed, parsePlain } from './lrc.js';
import { writeLrc, writeSimpleLrc } from './lrc-write.js';
import { parseStamp, formatStamp, parseDuration, formatDuration } from './time.js';
import { checkDoc } from '../../contracts/lyrics.js';

const dir = new URL('./testdata/', import.meta.url);
const fixtures = readdirSync(dir).filter((f) => f.endsWith('.lrc'));

test('timestamps: 1, 2 and 3 digit fractions, single-digit minutes, colon fraction', () => {
  assert.equal(parseStamp('01:23.45'), 83450);
  assert.equal(parseStamp('1:23.456'), 83456);
  assert.equal(parseStamp('0:03.5'), 3500);
  assert.equal(parseStamp('00:10:25'), 10250);
  assert.equal(parseStamp('00:10'), 10000);
  assert.equal(parseStamp('00:61.00'), null);
  assert.equal(parseStamp('ar:x'), null);
  assert.equal(formatStamp(83450), '01:23.45');
  assert.equal(formatStamp(83456), '01:23.456');
  assert.equal(formatStamp(0), '00:00.00');
  assert.equal(parseDuration('03:41.27'), 221.27);
  assert.equal(parseDuration('221'), 221);
  assert.equal(parseDuration('soon'), null);
  assert.equal(formatDuration(221.27), '03:41.27');
});

test('line LRC, metadata and multiple timestamps per line', () => {
  const doc = parseLrc(
    '[ar:A]\n[ti:T]\n[al:Al]\n[length:3:00]\n[00:20.00][00:05.00]chorus\n[00:10.00]verse\n',
  );
  assert.equal(doc.kind, 'synced');
  assert.deepEqual(doc.meta, { artist: 'A', title: 'T', album: 'Al', length: 180 });
  assert.deepEqual(
    doc.lines.map((l) => [l.t, l.text]),
    [
      [5, 'chorus'],
      [10, 'verse'],
      [20, 'chorus'],
    ],
  );
  assert.deepEqual(checkDoc(doc), []);
});

test('offset, translations, singer prefixes and other tags', () => {
  const doc = parseLrc('[offset:+500]\n[by:me]\n[00:01.00]v2: Hola\n[tr:Hello]\n[00:02.00]plain');
  assert.equal(doc.offset, 0.5);
  assert.deepEqual(doc.meta.other, { by: 'me' });
  assert.deepEqual(doc.lines[0], { t: 1, text: 'Hola', voice: 'v2', tr: 'Hello' });
  assert.deepEqual(doc.lines[1], { t: 2, text: 'plain' });
  assert.equal(parseLrc('[offset:-250]\n[00:01.00]x').offset, -0.25);
});

test('enhanced LRC word tags, closing tag sets the end', () => {
  const doc = parseLrc('[00:05.00]<00:05.00>Wind <00:05.40>the <00:05.70>key<00:07.00>');
  const l = doc.lines[0];
  assert.equal(l.text, 'Wind the key');
  assert.deepEqual(
    l.words?.map((w) => [w.t, w.text]),
    [
      [5, 'Wind '],
      [5.4, 'the '],
      [5.7, 'key'],
    ],
  );
  assert.equal(l.end, 7);
  /* spaced A2 style and text before the first tag */
  const b = parseLrc('[00:01.00] Hey <00:01.50> you').lines[0];
  assert.equal(b.text, 'Hey you');
  assert.deepEqual(
    b.words?.map((w) => w.t),
    [1, 1.5],
  );
});

test('plain text: unsynced doc with stanzas; parsePlain never interprets brackets', () => {
  const doc = parseLrc('\n\nOne\n\n\n\nTwo\n\n');
  assert.equal(doc.kind, 'unsynced');
  assert.deepEqual(
    doc.lines.map((l) => [l.t, l.text]),
    [
      [-1, 'One'],
      [-1, ''],
      [-1, 'Two'],
    ],
  );
  const p = parsePlain('[00:01.00]not a stamp\n[ar:not meta]\n');
  assert.deepEqual(
    p.lines.map((l) => l.text),
    ['[00:01.00]not a stamp', '[ar:not meta]'],
  );
  assert.equal(p.kind, 'unsynced');
});

test('problems are reported, not thrown', () => {
  const r = parseLrcDetailed(
    '[00:10.00]b\n[00:05.00]a\n[00:99.00]bad\nstray\n[offset:abc]\n[tr:orphan',
  );
  assert.deepEqual(
    r.doc.lines.map((l) => l.text),
    ['a', 'b'],
  );
  assert.ok(r.problems.includes('line 2: out of order'));
  assert.ok(r.problems.includes('line 3: bad timestamp'));
  assert.ok(r.problems.includes('line 5: bad offset'));
  assert.ok(r.problems.includes('line 6: tag not closed'));
  assert.ok(r.problems.includes('lines without a timestamp ignored'));
});

test('BOM, CRLF and lone CR', () => {
  const doc = parseLrc('﻿[ti:x]\r\n[00:01.00]a\r[00:02.00]b\r\n');
  assert.equal(doc.meta.title, 'x');
  assert.deepEqual(
    doc.lines.map((l) => l.text),
    ['a', 'b'],
  );
});

test('round trip is lossless for every fixture .lrc', () => {
  assert.ok(fixtures.length >= 6);
  for (const f of fixtures) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    const doc = parseLrc(text);
    assert.ok(doc.lines.length > 0, f);
    assert.deepEqual(checkDoc(doc), [], f);
    const again = parseLrc(writeLrc(doc));
    assert.deepEqual(again, doc, f);
    /* the written form is a fixed point */
    assert.equal(writeLrc(again), writeLrc(doc), f);
  }
});

test('canonical fixtures are written back byte for byte', () => {
  for (const f of ['line-level.lrc', 'enhanced.lrc', 'duet.lrc', 'plain.lrc']) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    assert.equal(writeLrc(parseLrc(text)), text, f);
  }
});

test('simple LRC drops word tags; values cannot break out of their line', () => {
  const doc = parseLrc('[00:05.00]<00:05.00>Wind <00:05.40>up<00:06.00>');
  assert.equal(writeSimpleLrc(doc), '[00:05.00]Wind up\n');
  const evil = writeLrc({
    kind: 'synced',
    meta: { title: 'a]\n[00:00.00]injected' },
    lines: [{ t: 1, text: 'x\n[00:02.00]y' }],
  });
  const back = parseLrc(evil);
  assert.equal(back.lines.length, 1);
});
