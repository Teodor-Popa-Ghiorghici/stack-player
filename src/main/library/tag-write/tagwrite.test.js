import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryService } from '../service.js';
import { flac, mp3, id3v2, txt } from '../../../shared/tags/testkit.js';

test('tag editor: plan, write FLAC and MP3 (audio untouched), library reads them back, undo restores bytes', async () => {
  const base = mkdtempSync(join(tmpdir(), 'stack-tagw-'));
  const music = join(base, 'Music', 'Album');
  mkdirSync(music, { recursive: true });
  const fa = join(music, '01 a.flac');
  const ma = join(music, '02 b.mp3');
  const oa = join(music, '03 c.ogg');
  writeFileSync(fa, flac({ comments: { TITLE: 'A', ARTIST: 'X', ALBUM: 'Old', REPLAYGAIN_TRACK_GAIN: '-3.00 dB' }, samples: 44100 * 10, audio: 4000 }));
  writeFileSync(ma, mp3({ id3: id3v2([['TIT2', txt('B')], ['TPE1', txt('X')], ['TALB', txt('Old')]]), frames: 30 }));
  writeFileSync(oa, Buffer.from('OggS'));
  const before = { f: readFileSync(fa), m: readFileSync(ma) };
  const lib = createLibraryService({ dir: join(base, 'data'), workers: 1 });
  try {
    lib.addRoot(join(base, 'Music'));
    await lib.scan();
    const ids = lib.tracks({ limit: 10, sort: 'title' }).items.map((t) => t.id);
    assert.equal(ids.length, 2);
    const plan = lib.tagPlan(ids, { album: 'Nouveau Été', trackNo: '#/#' });
    assert.deepEqual(plan.map((r) => r.format), ['flac', 'mp3']);
    assert.equal(plan[1].set.trackNo, '2/2');

    const r = await lib.tagWrite(ids, { album: 'Nouveau Été', trackNo: '#/#' });
    assert.equal(r.written, 2);
    assert.deepEqual(r.failed, []);
    await lib.idle();
    const albums = lib.tracks({ limit: 10, sort: 'title' }).items.map((t) => [t.album, t.trackNo]);
    assert.deepEqual(albums, [['Nouveau Été', 1], ['Nouveau Été', 2]]);
    /* the audio after the tag is the same bytes; ReplayGain kept */
    const f2 = readFileSync(fa);
    assert.deepEqual(f2.subarray(f2.length - 4000), before.f.subarray(before.f.length - 4000));
    assert.ok(f2.includes(Buffer.from('REPLAYGAIN_TRACK_GAIN=-3.00 dB')));
    const m2 = readFileSync(ma);
    assert.deepEqual(m2.subarray(m2.length - 1000), before.m.subarray(before.m.length - 1000));

    const u = await lib.tagUndo(/** @type {string} */ (r.batch));
    assert.equal(u.restored, 2);
    assert.deepEqual(readFileSync(fa), before.f);
    assert.deepEqual(readFileSync(ma), before.m);
    await lib.idle();
    assert.deepEqual(lib.tracks({ limit: 10, sort: 'title' }).items.map((t) => t.album), ['Old', 'Old']);
  } finally {
    await lib.close();
    rmSync(base, { recursive: true, force: true });
  }
});
