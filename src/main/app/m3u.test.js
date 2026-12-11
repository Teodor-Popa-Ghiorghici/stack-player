import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { parseM3u } from './m3u.js';
import { classify, naturalCompare } from './kinds.js';

const base = resolve('/music/lists');

test('m3u8: relative, absolute, EXTINF, URLs skipped', () => {
  const abs = resolve('/other/b.mp3');
  const text = [
    '﻿#EXTM3U',
    '#EXTINF:123,Artist - Song',
    '../a.flac',
    '',
    'https://example.invalid/stream.mp3',
    abs,
    '#EXTINF:-1,',
    'sub\\c.wav',
  ].join('\r\n');
  assert.deepEqual(parseM3u(text, base), [
    { path: resolve('/music/a.flac'), duration: 123, title: 'Artist - Song' },
    { path: abs },
    { path: join(base, 'sub', 'c.wav') },
  ]);
});

test('classify by extension, case-insensitive', () => {
  assert.equal(classify('/x/A.FLAC', false), 'audio');
  assert.equal(classify('/x/list.m3u8', false), 'playlist');
  assert.equal(classify('/x/song.lrc', false), 'lyrics');
  assert.equal(classify('/x/dark.stacktheme', false), 'theme');
  assert.equal(classify('/x/readme.txt', false), null);
  assert.equal(classify('/x/folder.mp3', true), 'folder');
  assert.ok(naturalCompare('Track 2', 'track 10') < 0);
});
