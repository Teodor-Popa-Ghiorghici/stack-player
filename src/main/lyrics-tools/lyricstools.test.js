import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveLyrics } from './save.js';
import { scanFolder } from './scan.js';
import { syncedFlags } from './missing.js';
import { parseLrc } from '../../shared/lyrics/lrc.js';

const dir = mkdtempSync(join(tmpdir(), 'stack-lt-'));
const store = join(dir, 'store');
const audio = join(dir, 'Song One.flac');
writeFileSync(audio, 'not really audio');

test('save writes valid LRC beside the song, re-written by main', async () => {
  const r = await saveLyrics({ audio, where: 'music', lrc: '[00:01.00]one\njunk <b>\n[00:02.00]two\n', title: 'Song One' }, { storeDir: store });
  assert.equal(r.file, join(dir, 'Song One.lrc'));
  const text = readFileSync(r.file, 'utf8');
  assert.deepEqual(parseLrc(text).lines.map((l) => l.text), ['one', 'two']);
  assert.ok(!text.includes('junk'), 'untimed junk is not written');
  /* a second save keeps the first as .bak */
  await saveLyrics({ audio, where: 'music', lrc: '[00:01.00]uno\n' }, { storeDir: store });
  assert.ok(existsSync(`${r.file}.bak`));
  assert.match(readFileSync(r.file, 'utf8'), /uno/);
});

test('save to the store uses Artist - Title.lrc; bad requests are refused', async () => {
  const r = await saveLyrics({ audio, where: 'store', lrc: '[00:01.00]one\n', artist: 'A/B', title: 'Song One' }, { storeDir: store });
  assert.equal(r.file, join(store, 'A B - Song One.lrc'));
  await assert.rejects(saveLyrics({ audio: join(dir, 'nope.flac'), where: 'music', lrc: '[00:01.00]x' }, { storeDir: store }));
  await assert.rejects(saveLyrics({ audio, where: 'music', lrc: '' }, { storeDir: store }));
  await assert.rejects(saveLyrics({ audio: r.file, where: 'music', lrc: '[00:01.00]x' }, { storeDir: store }));
  await assert.rejects(saveLyrics({ audio, where: 'store', lrc: '[00:01.00]x' }, { storeDir: store }), /title/);
});

test('a read-only music folder sends the lyrics to the store', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const ro = join(dir, 'ro');
  mkdirSync(ro);
  const a = join(ro, 'x.flac');
  writeFileSync(a, 'x');
  chmodSync(ro, 0o555);
  const r = await saveLyrics({ audio: a, where: 'music', lrc: '[00:01.00]x\n', artist: 'Ar', title: 'Ti' }, { storeDir: store });
  chmodSync(ro, 0o755);
  assert.equal(r.moved, true);
  assert.equal(r.file, join(store, 'Ar - Ti.lrc'));
});

test('scan reads names and header tags a few folders deep', async () => {
  const lrc = join(dir, 'lrc');
  mkdirSync(join(lrc, 'a', 'b'), { recursive: true });
  writeFileSync(join(lrc, 'x.lrc'), '[ar:Ar]\n[ti:Ti]\n[length:03:20]\n[00:01.00]x\n');
  writeFileSync(join(lrc, 'a', 'b', 'y.LRC'), '[00:01.00]y\n');
  writeFileSync(join(lrc, 'a', 'z.txt'), 'z');
  const { files } = await scanFolder(lrc);
  assert.deepEqual(files.map((f) => f.path.slice(lrc.length + 1).replace(/\\/g, '/')).sort(), ['a/b/y.LRC', 'x.lrc']);
  assert.deepEqual(files.find((f) => f.path.endsWith('x.lrc')), { path: join(lrc, 'x.lrc'), artist: 'Ar', title: 'Ti', length: 200 });
});

test('synced flags: sidecar LRC yes, plain .lrc or nothing no', async () => {
  const d = join(dir, 'flags');
  mkdirSync(d);
  for (const n of ['a', 'b', 'c']) writeFileSync(join(d, `${n}.wav`), 'x');
  writeFileSync(join(d, 'a.lrc'), '[00:01.00]x\n');
  writeFileSync(join(d, 'b.lrc'), 'plain only\n');
  const flags = await syncedFlags(['a', 'b', 'c'].map((n) => ({ path: join(d, `${n}.wav`), title: n })), { storeDir: store });
  assert.deepEqual(flags, [true, false, false]);
});
