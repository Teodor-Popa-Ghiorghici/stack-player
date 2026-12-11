import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTags, memorySource } from './index.js';
import { cat, id3v2, id3v1, txt, txxx, comm, apic, sylt, mp3, apev2, latin1 } from './testkit.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
/** @param {Uint8Array} b */
const read = (b) => readTags(memorySource(b), { pictures: true });

test('ID3v2.4: full field set, multi-value artists, ReplayGain, lyrics, picture', async () => {
  const tag = id3v2([
    ['TIT2', txt('Señor 日本語')],
    ['TPE1', txt('A\0B')],
    ['TPE2', txt('Album Artist')],
    ['TALB', txt('The Album')],
    ['TRCK', txt('3/12')],
    ['TPOS', txt('2/2')],
    ['TDRC', txt('1999-04-05')],
    ['TCON', txt('(8)')],
    ['TCOM', txt('Composer')],
    ['TPE3', txt('Conductor')],
    ['TBPM', txt('128')],
    ['TKEY', txt('Am')],
    ['TMOO', txt('Calm')],
    ['TPUB', txt('Label')],
    ['TSRC', txt('USABC9900001')],
    ['TCMP', txt('1')],
    ['TSOP', txt('Artist, The')],
    ['TSO2', txt('AA sort')],
    ['TXXX', txxx('REPLAYGAIN_TRACK_GAIN', '-6.54 dB')],
    ['TXXX', txxx('replaygain_album_peak', '0.998')],
    ['COMM', comm('eng', 'iTunNORM', ' 0000 0000')],
    ['COMM', comm('eng', '', 'A real comment')],
    ['USLT', comm('eng', '', 'line one\nline two')],
    ['SYLT', sylt([[1000, 'one'], [2500, 'two']])],
    ['APIC', apic('image/png', PNG)],
  ]);
  const r = await read(mp3({ id3: tag, lame: { delay: 576, padding: 1000 } }));
  assert.ok(r);
  const t = r.tags;
  assert.equal(t.title, 'Señor 日本語');
  assert.equal(t.artist, 'A; B');
  assert.equal(t.albumArtist, 'Album Artist');
  assert.equal(t.album, 'The Album');
  assert.deepEqual([t.trackNo, t.trackTotal, t.discNo, t.discTotal], [3, 12, 2, 2]);
  assert.equal(t.year, 1999);
  assert.equal(t.genre, 'Jazz');
  assert.equal(t.composer, 'Composer');
  assert.equal(t.conductor, 'Conductor');
  assert.equal(t.bpm, 128);
  assert.equal(t.key, 'Am');
  assert.equal(t.mood, 'Calm');
  assert.equal(t.label, 'Label');
  assert.equal(t.isrc, 'USABC9900001');
  assert.equal(t.compilation, true);
  assert.equal(t.sort.artist, 'Artist, The');
  assert.equal(t.sort.albumArtist, 'AA sort');
  assert.deepEqual(t.gain, { trackGain: -6.54, albumPeak: 0.998 });
  assert.equal(t.comment, 'A real comment');
  assert.equal(t.lyrics.text, 'line one\nline two');
  assert.deepEqual(t.lyrics.synced, [{ ms: 1000, text: 'one' }, { ms: 2500, text: 'two' }]);
  assert.equal(t.pictures.length, 1);
  assert.equal(t.pictures[0].mime, 'image/png');
  assert.deepEqual([...t.pictures[0].data], [...PNG]);
  assert.deepEqual(t.formats, ['id3v2.4']);
  assert.equal(r.tech.codec, 'mp3');
  assert.deepEqual(r.tech.gapless, { delay: 576, padding: 1000 });
});

test('ID3v2.3 with UTF-16 text and ID3v2.2 with three-letter frames', async () => {
  const v3 = await read(mp3({ id3: id3v2([['TIT2', txt('Ünïcode ☃', 1)], ['TYER', txt('2004', 0)]], { ver: 3 }) }));
  assert.equal(v3?.tags.title, 'Ünïcode ☃');
  assert.equal(v3?.tags.year, 2004);
  const v2 = await read(
    mp3({ id3: id3v2([['TT2', txt('Old', 0)], ['TP1', txt('Older', 0)], ['PIC', cat([0], 'PNG', [3, 0], PNG)]], { ver: 2 }) }),
  );
  assert.equal(v2?.tags.title, 'Old');
  assert.equal(v2?.tags.artist, 'Older');
  assert.equal(v2?.tags.pictures[0].mime, 'image/png');
  assert.deepEqual(v2?.tags.formats, ['id3v2.2']);
});

test('ID3v2.3 whole-tag unsynchronisation is undone', async () => {
  const body = cat('TIT2', [0, 0, 0, 4], [0, 0], [0], latin1('\xff\x00ab').subarray(0, 1), [0], 'ab');
  const tag = cat('ID3', [3, 0, 0x80], [0, 0, 0, body.length], body);
  const r = await read(mp3({ id3: tag }));
  assert.equal(r?.tags.title, 'ÿab');
});

test('ID3v2.4 frame with a plain (non-syncsafe) size is still read', async () => {
  const long = 'x'.repeat(200);
  const d = txt(long);
  const body = cat('TIT2', [0, 0, 0, d.length], [0, 0], d, 'TALB', [0, 0, 0, 4], [0, 0], txt('Alb'));
  const tag = cat('ID3', [4, 0, 0], [0, 0, 2, body.length - 256], body);
  const r = await read(mp3({ id3: tag }));
  assert.equal(r?.tags.title, long);
  assert.equal(r?.tags.album, 'Alb');
});

test('ID3v1.1 and APEv2 fill only what ID3v2 left empty', async () => {
  const id3 = id3v2([['TIT2', txt('From v2')]]);
  const tail = cat(apev2({ Title: 'From APE', Album: 'APE album', 'Replaygain_Track_Gain': '+1.5 dB' }), id3v1({ title: 'From v1', artist: 'V1 Artist', year: '1987', track: 7, genre: 17 }));
  const r = await read(mp3({ id3, tail }));
  const t = r?.tags;
  assert.equal(t?.title, 'From v2');
  assert.equal(t?.album, 'APE album');
  assert.equal(t?.artist, 'V1 Artist');
  assert.equal(t?.trackNo, 7);
  assert.equal(t?.genre, 'Rock');
  assert.equal(t?.gain.trackGain, 1.5);
  assert.deepEqual(t?.formats, ['id3v2.4', 'apev2', 'id3v1']);
  /* the duration ignores the trailing tags */
  assert.equal(r?.tech.duration.toFixed(3), ((40 * 1152) / 44100).toFixed(3));
});

test('MP3 without Xing: constant bitrate estimate; garbage is not a format', async () => {
  const r = await read(mp3({ xing: false, frames: 100 }));
  assert.equal(r?.tech.bitrate, 128000);
  assert.ok(Math.abs((r?.tech.duration || 0) - (100 * 417 * 8) / 128000) < 1e-6);
  assert.equal(await read(latin1('not audio at all, just text'.repeat(20))), null);
});

test('pictures are skipped unless asked for', async () => {
  const b = mp3({ id3: id3v2([['APIC', apic('image/png', PNG)]]) });
  assert.equal((await readTags(memorySource(b)))?.tags.pictures.length, 0);
});
