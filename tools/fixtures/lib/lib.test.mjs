import { test } from 'node:test';
import assert from 'node:assert/strict';
import { id3v2, readId3Frames } from './id3.mjs';
import { parseFlac, writeFlac, readVorbisComments } from './flacmeta.mjs';
import { toVorbis, toId3, toMp4Args } from './tagmodel.mjs';
import { lrc, enhancedLrc, plain, LINES } from './lyrics.mjs';
import { gaplessSignal, edged, pinkNoise } from './signals.mjs';
import { ppm } from './image.mjs';
import { FULL } from '../sets/tags.mjs';

/** A FLAC stream with only STREAMINFO (34 zero bytes) and fake frame bytes. */
const fakeFlac = () =>
  Buffer.concat([Buffer.from('fLaC'), Buffer.from([0x80, 0, 0, 34]), Buffer.alloc(34), Buffer.from([0xff, 0xf8, 1, 2, 3])]);

test('every field of the full tag model reaches Vorbis comments and ID3', () => {
  const v = Object.fromEntries(toVorbis(FULL));
  for (const k of ['ALBUMARTIST', 'DISCNUMBER', 'COMPOSER', 'CONDUCTOR', 'BPM', 'INITIALKEY', 'MOOD', 'COMMENT', 'LABEL', 'ISRC', 'COMPILATION', 'ARTISTSORT', 'ALBUMSORT', 'ALBUMARTISTSORT', 'TITLESORT', 'REPLAYGAIN_TRACK_GAIN', 'REPLAYGAIN_ALBUM_PEAK', 'LYRICS'])
    assert.ok(v[k], k);
  assert.equal(v.REPLAYGAIN_TRACK_GAIN, '-6.42 dB');
  const ids = toId3(FULL).map((f) => f.id);
  for (const id of ['TPE2', 'TPOS', 'TCOM', 'TPE3', 'TBPM', 'TKEY', 'TMOO', 'TPUB', 'TSRC', 'TCMP', 'TSOP', 'TSO2', 'COMM', 'TXXX']) assert.ok(ids.includes(id), id);
  assert.ok(toMp4Args(FULL).includes('lyrics=' + FULL.lyrics));
});

test('FLAC metadata rewrite keeps STREAMINFO and audio, replaces comments, adds a picture', () => {
  const f = parseFlac(fakeFlac());
  const out = writeFlac(f, [['TITLE', 'Kōri'], ['LYRICS', 'a=b']], { mime: 'image/png', data: Buffer.from([1, 2]), width: 1, height: 1 });
  const back = parseFlac(out);
  assert.deepEqual(back.blocks.map((b) => b.type), [0, 4, 6, 1]);
  assert.deepEqual(back.audio, Buffer.from([0xff, 0xf8, 1, 2, 3]));
  assert.deepEqual(readVorbisComments(out), [['TITLE', 'Kōri'], ['LYRICS', 'a=b']]);
  assert.throws(() => parseFlac(Buffer.from('nope')), /FLAC/);
});

test('ID3v2.4 tag holds text, TXXX, USLT, SYLT and APIC frames with syncsafe sizes', () => {
  const tag = id3v2([
    { id: 'TIT2', text: 'Ăstra' },
    { id: 'TXXX', desc: 'REPLAYGAIN_TRACK_GAIN', text: '-1.00 dB' },
    { id: 'USLT', text: plain() },
    { id: 'SYLT', lines: LINES },
    { id: 'APIC', mime: 'image/jpeg', data: Buffer.alloc(300, 7) },
  ]);
  assert.equal(tag.toString('latin1', 0, 5), 'ID3\x04\x00');
  for (let i = 6; i < 10; i++) assert.ok(tag[i] < 0x80);
  const frames = readId3Frames(tag);
  assert.deepEqual(frames.map((f) => f.id), ['TIT2', 'TXXX', 'USLT', 'SYLT', 'APIC']);
  assert.equal(frames[0].body.toString('utf8', 1), 'Ăstra');
  const sylt = frames[3].body;
  assert.deepEqual([sylt[4], sylt[5]], [2, 1], 'ms timestamps, lyrics content');
  assert.equal(sylt.readUInt32BE(7 + Buffer.byteLength(LINES[0].text) + 1), LINES[0].ms);
  assert.equal(frames[4].body.length, 1 + 10 + 1 + 1 + 1 + 300);
});

test('LRC and enhanced LRC carry every line with timestamps', () => {
  const l = lrc({ title: 'T', artist: 'A' }).split('\n');
  assert.equal(l[0], '[ti:T]');
  assert.equal(l[2], '[00:00.50]Paper lanterns over the harbour');
  const e = enhancedLrc({ title: 'T', artist: 'A' }).split('\n');
  assert.match(e[3], /^\[00:03\.20\]<00:03\.20>Counting <00:03\.55>signals/);
});

test('signals are deterministic and shaped as documented', () => {
  assert.deepEqual(pinkNoise(8000, 1, -20, 5).channels[0], pinkNoise(8000, 1, -20, 5).channels[0]);
  const g = gaplessSignal(8000, 1);
  assert.equal(g.channels[0][0], 0);
  const e = edged(8000, 4, 440);
  assert.equal(e.leadSamples, 8000);
  assert.equal(e.fadeStart, 16000);
  assert.ok(e.audio.channels[0].subarray(0, 8000).every((v) => v === 0));
  assert.equal(ppm(4, 2, [0, 0, 0], [255, 255, 255]).length, 'P6\n4 2\n255\n'.length + 24);
});
