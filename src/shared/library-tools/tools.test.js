import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDupes, better } from './dupes.js';
import { dayAgo, onThisDay } from './onthisday.js';
import { bookletPages, cleanNotes, PAGE_CHARS } from './notes.js';

const tr = (/** @type {any} */ o) => ({ id: o.id, path: `/m/${o.id}`, title: 'Blue Hour', artist: 'Cobalt', duration: 200, ...o });

test('dupes: same song in two formats, best is lossless with more bits', () => {
  const g = findDupes([
    tr({ id: '1', codec: 'mp3', bitrate: 320000 }),
    tr({ id: '2', codec: 'flac', bitDepth: 16, sampleRate: 44100, duration: 201.2 }),
    tr({ id: '3', codec: 'flac', bitDepth: 24, sampleRate: 96000, duration: 199.5, title: 'BLUE  HOUR', artist: 'cobalt' }),
    tr({ id: '4', title: 'Blue Hour', duration: 320 }),
    tr({ id: '5', title: 'Other' }),
  ]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].tracks.map((t) => t.id), ['3', '2', '1']);
  assert.equal(g[0].best, '3');
});

test('dupes: equal quality keeps the older file; untitled rows are ignored', () => {
  assert.ok(better(tr({ id: 'a', added: 1 }), tr({ id: 'b', added: 2 })) < 0);
  assert.equal(findDupes([tr({ id: '1', title: ' ' }), tr({ id: '2', title: ' ' })]).length, 0);
});

test('on this day: the same date a year ago; 29 Feb falls back', () => {
  const now = new Date(2026, 5, 15, 13).getTime();
  const d = dayAgo(now);
  assert.equal(new Date(d.from).toDateString(), new Date(2025, 5, 15).toDateString());
  assert.equal(d.to - d.from, 24 * 3600e3);
  const leap = dayAgo(new Date(2028, 1, 29).getTime());
  assert.equal(new Date(leap.from).getDate(), 28);
  const firsts = [{ album: 'a', first: new Date(2025, 5, 15, 9).getTime() }, { album: 'b', first: new Date(2025, 5, 14, 23).getTime() }, { album: 'c', first: new Date(2025, 5, 15, 22).getTime() }];
  assert.deepEqual(onThisDay(firsts, now).map((f) => f.album), ['c', 'a']);
});

test('notes: cleaned and paged at blank lines', () => {
  assert.equal(cleanNotes(' a  \r\nb\r\n\r\n'), 'a\nb');
  const para = 'word '.repeat(100).trim();
  const pages = bookletPages([para, para, para].join('\n\n'));
  assert.equal(pages.length, 3);
  assert.ok(pages.every((p) => p.length <= PAGE_CHARS * 1.5));
  assert.deepEqual(bookletPages(''), []);
});
