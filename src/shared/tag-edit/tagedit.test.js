import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planChanges, writable } from './plan.js';
import { editVorbis, readVorbis } from './vorbis.js';
import { editId3 } from './id3.js';
import { readTags, memorySource } from '../tags/index.js';
import { mp3, id3v2, txt, apic, txxx, cat } from '../tags/testkit.js';

test('plan: only real differences; # numbers in order; unknown formats not writable', () => {
  const rows = planChanges(
    [
      { id: '1', path: '/a/1.flac', values: { album: 'Old', trackNo: '' } },
      { id: '2', path: '/a/2.MP3', values: { album: 'New', trackNo: '' } },
      { id: '3', path: '/a/3.m4a', values: { album: 'Old' } },
    ],
    { album: 'New', trackNo: '#/#', genre: undefined },
  );
  assert.deepEqual(rows[0].diff, [{ field: 'album', from: 'Old', to: 'New' }, { field: 'trackNo', from: '', to: '1/3' }]);
  assert.deepEqual(rows[1].diff, [{ field: 'trackNo', from: '', to: '2/3' }]);
  assert.equal(rows[2].format, null);
  assert.deepEqual(writable(rows).map((r) => r.id), ['1', '2']);
});

test('vorbis: set replaces all copies, empty removes, others kept', () => {
  const te = new TextEncoder();
  const f = ['TITLE=a', 'title=b', 'REPLAYGAIN_TRACK_GAIN=-3 dB', 'GENRE=Rock'].map((s) => te.encode(s));
  const body = cat([3, 0, 0, 0], 'xyz', [f.length, 0, 0, 0], ...f.flatMap((x) => [[x.length, 0, 0, 0], x]));
  const out = readVorbis(editVorbis(body, { title: 'Ново', genre: '', album: 'Ünité' }));
  assert.deepEqual(out, { REPLAYGAIN_TRACK_GAIN: '-3 dB', TITLE: 'Ново', ALBUM: 'Ünité' });
});

test('id3 v2.4 and v2.3: frames replaced, picture and TXXX kept, the reader sees the new values', async () => {
  for (const ver of [4, 3]) {
    const pic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const old = id3v2([['TIT2', txt('Old', ver === 4 ? 3 : 0)], ['APIC', apic('image/png', pic)], ['TXXX', txxx('REPLAYGAIN_TRACK_GAIN', '-2.00 dB')]], { ver, pad: 600 });
    const file = mp3({ id3: old, frames: 10 });
    const r = editId3(file, { title: 'Café Ölmez', artist: 'サクラ', year: '1999' });
    assert.equal(r.inPlace, true, `v2.${ver} fits its padding`);
    assert.equal(r.bytes.length, r.oldSize);
    const next = cat(r.bytes, file.subarray(r.oldSize));
    const t = await readTags(memorySource(next), { pictures: true });
    {
      assert.equal(t.tags.title, 'Café Ölmez');
      assert.equal(t.tags.artist, 'サクラ');
      assert.equal(t.tags.year, 1999);
      assert.equal(t.tags.pictures?.length, 1);
      assert.ok(Math.abs((t.tags.gain?.trackGain ?? 0) + 2) < 1e-6, JSON.stringify(t.tags.gain));
    }
  }
});

test('id3: a file without a tag gets one; v2.2 is refused', () => {
  const file = mp3({ frames: 4 });
  const r = editId3(file, { title: 'x' });
  assert.equal(r.oldSize, 0);
  assert.equal(r.inPlace, false);
  assert.throws(() => editId3(id3v2([['TT2', txt('a', 0)]], { ver: 2 }), { title: 'b' }));
});
