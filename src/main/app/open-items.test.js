import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveOpen } from './open-items.js';
import { makeWav } from './wav-fixture.js';

test('files, folders (natural order), playlists, lyrics, themes, missing', async () => {
  const d = mkdtempSync(join(tmpdir(), 'stack-open-'));
  mkdirSync(join(d, 'album', 'cd2'), { recursive: true });
  writeFileSync(join(d, 'album', 'Track 10.wav'), makeWav({ seconds: 1 }));
  writeFileSync(join(d, 'album', 'Track 2.wav'), makeWav({ seconds: 2 }));
  writeFileSync(join(d, 'album', 'cd2', 'x.mp3'), 'not really mp3');
  writeFileSync(join(d, 'album', 'notes.txt'), 'x');
  writeFileSync(join(d, 'one.wav'), makeWav({ seconds: 0.5 }));
  writeFileSync(join(d, 'list.m3u8'), '#EXTINF:42,Named\none.wav\nmissing.flac\n');
  writeFileSync(join(d, 'a.lrc'), '[00:01.00]hi');
  writeFileSync(join(d, 'b.stacktheme'), '{}');

  const r = await resolveOpen([
    join(d, 'one.wav'),
    join(d, 'album'),
    join(d, 'list.m3u8'),
    join(d, 'a.lrc'),
    join(d, 'b.stacktheme'),
    join(d, 'nope.wav'),
  ]);
  assert.deepEqual(
    r.tracks.map((t) => [t.title, t.duration]),
    [
      ['one', 0.5],
      ['x', 0],
      ['Track 2', 2],
      ['Track 10', 1],
      ['Named', 0.5],
    ],
  );
  assert.equal(r.tracks[0].path, join(d, 'one.wav'));
  assert.equal(r.tracks[0].codec, 'wav');
  assert.deepEqual(r.lyrics, [join(d, 'a.lrc')]);
  assert.deepEqual(r.themes, [join(d, 'b.stacktheme')]);
  assert.deepEqual(r.skipped, [join(d, 'missing.flac'), join(d, 'nope.wav')]);
});
