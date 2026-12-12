import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sidecarPath, storeName, lrcFor } from './targets.js';
import { parseLrc } from '../lyrics/lrc.js';

test('sidecar path keeps folder and separator', () => {
  assert.equal(sidecarPath('/m/a/01 Song.flac'), '/m/a/01 Song.lrc');
  assert.equal(sidecarPath('C:\\Music\\x.y.mp3'), 'C:\\Music\\x.y.lrc');
  assert.equal(sidecarPath('noext'), 'noext.lrc');
});

test('store names are safe file names B13 can read back', () => {
  assert.equal(storeName('AC/DC', 'Back: in "Black"?'), 'AC DC - Back in Black.lrc');
  assert.equal(storeName('', 'T'), '_ - T.lrc');
  assert.equal(storeName('A - B', 'x...'), 'A B - x.lrc');
  assert.equal(storeName('A', '  '), null);
  assert.equal(storeName('..', 'con\u0000'), '_ - con.lrc');
});

test('lrcFor fills tags, adds the offset and round-trips', () => {
  const doc = parseLrc('[00:01.00]one\n[00:02.50]two\n');
  const text = lrcFor(doc, { artist: 'Ar', title: 'Ti', album: 'Al', duration: 61.234 }, 0.25);
  const back = parseLrc(text);
  assert.equal(back.meta.artist, 'Ar');
  assert.equal(back.meta.length, 61.23);
  assert.equal(back.offset, 0.25);
  assert.deepEqual(back.lines.map((l) => l.t), [1, 2.5]);
  assert.ok(!/offset/.test(lrcFor(doc, {}, 0)));
});
