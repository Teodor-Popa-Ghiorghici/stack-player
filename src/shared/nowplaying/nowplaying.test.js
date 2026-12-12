import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISCS, discOf, nextDisc, spinAngle, ARM, tonearm, reels, badge, MINI_SIZES, sizeOf, miniState, clockAt } from './index.js';
import { parseLrc } from '../lyrics/index.js';

test('disc: the listener wins, then the theme, then the CD', () => {
  assert.equal(discOf('vinyl', 'cassette'), 'vinyl');
  assert.equal(discOf('theme', 'cassette'), 'cassette');
  assert.equal(discOf('theme', undefined), 'cd');
  assert.equal(discOf('theme', 'gramophone'), 'cd');
  assert.equal(nextDisc('none'), 'cd');
  assert.deepEqual(DISCS.map(nextDisc), ['vinyl', 'cassette', 'none', 'cd']);
});

test('spin: vinyl turns at 33 1/3, a CD in 24 steps, none stands still', () => {
  assert.ok(Math.abs(spinAngle('vinyl', 0.45) - (100 / 3 / 60) * 0.45 * Math.PI * 2) < 1e-9);
  const step = Math.PI / 12;
  for (const c of [0.1, 0.33, 1.7]) {
    const a = spinAngle('cd', c);
    assert.ok(Math.abs(a / step - Math.round(a / step)) < 1e-9);
  }
  assert.equal(spinAngle('none', 50), 0);
  assert.ok(spinAngle('vinyl', 1e6) < Math.PI * 2);
});

test('tonearm rests without music and walks inward with the song', () => {
  assert.equal(tonearm(0.5, false), ARM.rest);
  assert.equal(tonearm(0, true), ARM.start);
  assert.equal(tonearm(1, true), ARM.end);
  assert.equal(tonearm(7, true), ARM.end);
  assert.equal(tonearm(NaN, true), ARM.start);
  assert.ok(tonearm(0.5, true) > ARM.start && tonearm(0.5, true) < ARM.end);
});

test('reels: tape moves left to right and keeps its length', () => {
  const a = reels(0, 10, 30), b = reels(1, 10, 30), m = reels(0.5, 10, 30);
  assert.deepEqual([a.left, a.right], [30, 10]);
  assert.deepEqual([b.left, b.right], [10, 30]);
  const area = (/** @type {{left: number, right: number}} */ r) => r.left ** 2 + r.right ** 2;
  assert.ok(Math.abs(area(m) - area(a)) < 1e-9);
});

test('badge: codec, bits and rate; lossless and hi-res', () => {
  assert.deepEqual(badge({ codec: 'flac', sampleRate: 96000, bitDepth: 24 }), { codec: 'FLAC', bits: 24, khz: '96', lossless: true, hires: true });
  assert.deepEqual(badge({ codec: 'flac', sampleRate: 44100, bitDepth: 16 }), { codec: 'FLAC', bits: 16, khz: '44.1', lossless: true, hires: false });
  assert.deepEqual(badge({ path: '/m/a.MP3' }), { codec: 'MP3', bits: 0, khz: '', lossless: false, hires: false });
  assert.equal(badge({ path: '/m/noext' }), null);
  assert.equal(badge(null), null);
});

test('mini: sizes grow S < M < L and unknown is M', () => {
  assert.ok(MINI_SIZES.s.h < MINI_SIZES.m.h && MINI_SIZES.m.h < MINI_SIZES.l.h);
  assert.equal(sizeOf('x'), 'm');
  assert.equal(sizeOf('l'), 'l');
});

test('mini state: the lit lyric line and the next; long tags are cut', () => {
  const doc = parseLrc('[00:01.00]one\n[00:03.00]two\n[00:05.00]three\n');
  const s = miniState({ track: { title: 'x'.repeat(5000), artist: 'A', duration: 10 }, pos: 3.5, at: 1000, playing: true, lyrics: { doc, offset: 0 }, lang: 'en' });
  assert.equal(s.line, 'two');
  assert.equal(s.next, 'three');
  assert.equal(s.title.length, 300);
  assert.equal(miniState({ track: null, pos: 0, at: 0, playing: false, lang: 'en' }).line, '');
});

test('mini clock runs on while playing, holds while paused, stops at the end', () => {
  const s = { pos: 10, at: 1000, dur: 12, playing: true, rate: 1 };
  assert.equal(clockAt(s, 2000), 11);
  assert.equal(clockAt({ ...s, rate: 2 }, 1500), 11);
  assert.equal(clockAt(s, 9000), 12);
  assert.equal(clockAt({ ...s, playing: false }, 9000), 10);
});
