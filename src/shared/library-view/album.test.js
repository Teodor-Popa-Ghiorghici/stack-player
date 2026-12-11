import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byDisc, formatOf, formats, clock, hoursMinutes } from './album.js';

const t = (o) => ({ id: '1', path: '/a', title: 'x', artist: 'a', album: 'b', duration: 60, ...o });

test('byDisc groups and totals per disc', () => {
  const g = byDisc([t({ discNo: 2, duration: 30 }), t({}), t({ discNo: 1, duration: 10 }), t({ discNo: 2 })]);
  assert.deepEqual(g.map((d) => [d.disc, d.tracks.length, d.duration]), [[1, 2, 70], [2, 2, 90]]);
});

test('formats name codec, depth and rate', () => {
  assert.equal(formatOf(t({ codec: 'flac', bitDepth: 24, sampleRate: 96000 })), 'FLAC 24/96');
  assert.equal(formatOf(t({ codec: 'flac', bitDepth: 16, sampleRate: 44100 })), 'FLAC 16/44.1');
  assert.equal(formatOf(t({ codec: 'mp3', sampleRate: 44100 })), 'MP3');
  assert.equal(formatOf(t({ codec: 'aac', sampleRate: 48000 })), 'AAC 48');
  assert.equal(formatOf(t({})), '');
  const f = formats([t({ codec: 'mp3' }), t({ codec: 'flac', bitDepth: 24, sampleRate: 96000 }), t({ codec: 'mp3' }), t({})]);
  assert.deepEqual(f, ['MP3', 'FLAC 24/96']);
});

test('clock and hoursMinutes', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(65.4), '1:05');
  assert.equal(clock(3725), '1:02:05');
  assert.deepEqual(hoursMinutes(3725), { h: 1, m: 2 });
});
