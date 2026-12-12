import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findLyrics, headerTags, looksSynced } from './find.js';
import { withOffset, saveOffset, readOffsets } from './offset.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'stack-lyrics-'));

test('withOffset changes only the [offset:] line', () => {
  const src = '[ti:A]\r\n[ar:B]\r\n[00:01.00]one\r\n';
  const a = withOffset(src, 250);
  assert.equal(a, '[ti:A]\r\n[ar:B]\r\n[offset:+250]\r\n[00:01.00]one\r\n');
  assert.equal(withOffset(a, -100), '[ti:A]\r\n[ar:B]\r\n[offset:-100]\r\n[00:01.00]one\r\n');
  assert.equal(withOffset(a, 0), src);
  assert.equal(withOffset(src, 0), src);
  assert.equal(withOffset('﻿[00:01.00]x\n', 40), '﻿[offset:+40]\n[00:01.00]x\n');
});

test('headerTags and looksSynced', () => {
  assert.deepEqual(headerTags('[ar: Cobalt ]\n[ti:Lanterns]\n[length: 3:05]\n[00:01.00]x'), { artist: 'Cobalt', title: 'Lanterns', length: 185 });
  assert.ok(looksSynced('intro\n[00:12.34]line'));
  assert.ok(!looksSynced('[Chorus]\nla la'));
});

test('sources in order: sidecar by name, then by tags, then the store; none', async () => {
  const dir = tmp();
  const store = join(dir, 'store');
  mkdirSync(store);
  const song = join(dir, 'Song.flac');
  writeFileSync(song, 'not audio');
  assert.equal((await findLyrics({ path: song, title: 'Song', artist: 'Band' }, { storeDir: store })).source, 'none');

  writeFileSync(join(store, 'Band - Song.lrc'), '[00:01.00]from store\n');
  const s = await findLyrics({ path: song, title: 'Song', artist: 'Band', duration: 100 }, { storeDir: store });
  assert.equal(s.source, 'store');
  assert.match(String(s.lrc), /from store/);

  writeFileSync(join(dir, 'other name.lrc'), '[ar:Band]\n[ti:Song]\n[length:01:40]\n[00:01.00]by tags\n');
  const t = await findLyrics({ path: song, title: 'Song', artist: 'Band', duration: 101 }, { storeDir: store });
  assert.equal(t.source, 'sidecar');
  assert.match(String(t.lrc), /by tags/);

  writeFileSync(join(dir, 'Song.lrc'), '[00:01.00]by name\n');
  const n = await findLyrics({ path: song }, { storeDir: store });
  assert.equal(n.source, 'sidecar');
  assert.equal(n.file, join(dir, 'Song.lrc'));
});

test('saveOffset writes the .lrc, or offsets.json for lyrics inside the file', async () => {
  const dir = tmp();
  const file = join(dir, 'a.lrc');
  writeFileSync(file, '[00:01.00]x\n');
  await saveOffset({ storeDir: join(dir, 'store'), file, path: join(dir, 'a.flac'), ms: 120 });
  assert.equal(readFileSync(file, 'utf8'), '[offset:+120]\n[00:01.00]x\n');
  await saveOffset({ storeDir: join(dir, 'store'), path: '/m/b.mp3', ms: -300 });
  assert.deepEqual(await readOffsets(join(dir, 'store')), { '/m/b.mp3': -300 });
  await saveOffset({ storeDir: join(dir, 'store'), path: '/m/b.mp3', ms: 0 });
  assert.deepEqual(await readOffsets(join(dir, 'store')), {});
});
