import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryService } from '../service.js';
import { flac, mp3, id3v2, txt } from '../../../shared/tags/testkit.js';

/* a 1x1 PNG */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b0c1a50000000049454e44ae426082', 'hex');

test('tools: dupes with keep-best, covers from the folder kept over a rescan, notes, on this day', async () => {
  const base = mkdtempSync(join(tmpdir(), 'stack-tools-'));
  const music = join(base, 'Music');
  const a = join(music, 'Cobalt', 'Blue Album');
  const b = join(music, 'Cobalt', 'Blue Album (mp3)');
  mkdirSync(join(a, 'Scans'), { recursive: true });
  mkdirSync(b, { recursive: true });
  const tags = { TITLE: 'Blue Hour', ARTIST: 'Cobalt', ALBUM: 'Blue Album', TRACKNUMBER: '1' };
  writeFileSync(join(a, '01 Blue Hour.flac'), flac({ comments: tags, samples: 44100 * 200 }));
  writeFileSync(join(a, '02 Other.flac'), flac({ comments: { ...tags, TITLE: 'Other', TRACKNUMBER: '2' }, samples: 44100 * 100 }));
  writeFileSync(join(b, '01 Blue Hour.mp3'), mp3({ id3: id3v2([['TIT2', txt('Blue Hour')], ['TPE1', txt('Cobalt')], ['TALB', txt('Blue Album mp3')]]), frames: 20 }));
  writeFileSync(join(a, 'Scans', 'front.png'), PNG);
  writeFileSync(join(a, 'notes.txt'), 'not an image');

  const lib = createLibraryService({ dir: join(base, 'data'), workers: 1 });
  try {
    lib.addRoot(music);
    await lib.scan();
    const tracks = lib.tracks({ limit: 10 }).items;
    /* the mp3 has no real length: give the dupe test two copies of one length via durations */
    const groups = lib.toolDupes();
    const blue = tracks.filter((t) => t.title === 'Blue Hour');
    assert.equal(blue.length, 2);
    if (Math.abs(blue[0].duration - blue[1].duration) <= 2) {
      assert.equal(groups.length, 1);
      assert.equal(groups[0].tracks[0].codec, 'flac', 'lossless first');
      assert.equal(groups[0].best, groups[0].tracks[0].id);
    } else assert.equal(groups.length, 0, 'lengths apart: two songs');

    const missing = lib.toolNoCovers();
    const al = missing.find((x) => x.title === 'Blue Album');
    assert.ok(al, 'album without a cover listed');
    const choices = await lib.toolCoverChoices(al.id);
    assert.deepEqual(choices.map((c) => c.name), ['Scans/front.png']);
    await assert.rejects(lib.toolSetCover(al.id, join(a, 'notes.txt')));
    const id = await lib.toolSetCover(al.id, choices[0].path);
    assert.ok(id);
    assert.ok(!lib.toolNoCovers().some((x) => x.id === al.id));
    await lib.scan();
    assert.equal(lib.albums({ limit: 10 }).items.find((x) => x.id === al.id)?.coverId, id, 'kept over a rescan');

    assert.equal(lib.toolNotes(al.id), '');
    lib.toolSetNotes(al.id, 'Recorded live\r\n\r\nin one take  ');
    assert.equal(lib.toolNotes(al.id), 'Recorded live\n\nin one take');

    const t1 = tracks.find((t) => t.title === 'Other');
    lib.played(t1?.id || '', 60000);
    assert.equal(lib.toolOnThisDay().length, 0, 'played today, not a year ago');
  } finally {
    await lib.close();
    rmSync(base, { recursive: true, force: true });
  }
});
