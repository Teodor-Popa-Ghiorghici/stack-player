import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTags, memorySource, cachedSource } from './index.js';
import { cat, flac, mp3, id3v2, txt, apev2, id3v1 } from './testkit.js';
import { ogg, mp4, wav, aiff, wavpack, monkeys } from './testkit-more.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 9, 9]);
/** @param {Uint8Array} b */
const read = (b) => readTags(memorySource(b), { pictures: true });
const near = (/** @type {number | undefined} */ a, /** @type {number} */ b) => assert.ok(Math.abs((a ?? NaN) - b) < 1e-3, `${a} ≈ ${b}`);

const COMMENTS = {
  TITLE: 'Título',
  ARTIST: ['One', 'Two'],
  ALBUM: 'Album',
  ALBUMARTIST: 'AA',
  TRACKNUMBER: '4',
  TRACKTOTAL: '10',
  DISCNUMBER: '1/2',
  DATE: '2010',
  CONDUCTOR: 'Cond',
  MOOD: 'Happy',
  LABEL: 'Lbl',
  COMPILATION: '1',
  REPLAYGAIN_ALBUM_GAIN: '-3.21 dB',
  UNSYNCEDLYRICS: 'words',
  ALBUMARTISTSORT: 'AA sort',
};

/** @param {import('./model.js').Tags | undefined} t */
function checkComments(t) {
  assert.equal(t?.title, 'Título');
  assert.equal(t?.artist, 'One; Two');
  assert.deepEqual([t?.trackNo, t?.trackTotal, t?.discNo, t?.discTotal], [4, 10, 1, 2]);
  assert.equal(t?.year, 2010);
  assert.equal(t?.conductor, 'Cond');
  assert.equal(t?.mood, 'Happy');
  assert.equal(t?.label, 'Lbl');
  assert.equal(t?.compilation, true);
  assert.equal(t?.gain.albumGain, -3.21);
  assert.equal(t?.lyrics.text, 'words');
  assert.equal(t?.sort.albumArtist, 'AA sort');
}

test('FLAC: STREAMINFO, Vorbis comments, PICTURE; ID3 in front is tolerated', async () => {
  const r = await read(cat(id3v2([['TCOM', txt('Composer')]]), flac({ rate: 96000, bits: 24, samples: 96000 * 5, comments: COMMENTS, picture: PNG })));
  assert.deepEqual(
    { ...r?.tech, bitrate: 0 },
    { container: 'flac', codec: 'flac', lossless: true, duration: 5, sampleRate: 96000, channels: 2, bitDepth: 24, bitrate: 0 },
  );
  checkComments(r?.tags);
  assert.equal(r?.tags.composer, 'Composer');
  assert.equal(r?.tags.pictures[0].mime, 'image/png');
});

test('Ogg Vorbis, Opus (pre-skip, 48 kHz) and Ogg FLAC', async () => {
  const v = await read(ogg({ codec: 'vorbis', granule: 44100 * 7, comments: COMMENTS }));
  assert.equal(v?.tech.codec, 'vorbis');
  near(v?.tech.duration, 7);
  assert.equal(v?.tech.bitrate, 160000);
  checkComments(v?.tags);
  const o = await read(ogg({ codec: 'opus', granule: 48000 * 2 + 312, preSkip: 312, comments: { TITLE: 'opus' } }));
  assert.equal(o?.tech.codec, 'opus');
  assert.equal(o?.tech.sampleRate, 48000);
  near(o?.tech.duration, 2);
  assert.equal(o?.tags.title, 'opus');
  const f = await read(ogg({ codec: 'flac', granule: 44100 * 3, comments: { TITLE: 'oggflac' } }));
  assert.equal(f?.tech.codec, 'flac');
  assert.equal(f?.tech.lossless, true);
  near(f?.tech.duration, 3);
  assert.equal(f?.tags.title, 'oggflac');
});

test('MP4: AAC and ALAC info, ilst items, iTunes freeform, cover; moov before or after mdat', async () => {
  for (const moovFirst of [true, false]) {
    const r = await read(
      mp4({
        moovFirst,
        seconds: 4,
        items: { '©nam': 'M4A title', '©ART': 'M4A artist', aART: 'AA', '©alb': 'Alb', '©day': '2020-01-01', '©lyr': 'mp4 words', soar: 'Sort' },
        track: [2, 9],
        freeform: { replaygain_track_gain: '-1.00 dB', MOOD: 'Dark', ISRC: 'GBXXX0000001' },
        cover: PNG,
      }),
    );
    assert.equal(r?.tech.codec, 'aac');
    assert.equal(r?.tech.bitrate, 256000);
    near(r?.tech.duration, 4);
    const t = r?.tags;
    assert.equal(t?.title, 'M4A title');
    assert.equal(t?.albumArtist, 'AA');
    assert.deepEqual([t?.trackNo, t?.trackTotal], [2, 9]);
    assert.equal(t?.year, 2020);
    assert.equal(t?.lyrics.text, 'mp4 words');
    assert.equal(t?.sort.artist, 'Sort');
    assert.equal(t?.gain.trackGain, -1);
    assert.equal(t?.mood, 'Dark');
    assert.equal(t?.isrc, 'GBXXX0000001');
    assert.equal(t?.pictures[0].mime, 'image/png');
  }
  const a = await read(mp4({ codec: 'alac', seconds: 2 }));
  assert.deepEqual([a?.tech.codec, a?.tech.lossless, a?.tech.bitDepth, a?.tech.sampleRate], ['alac', true, 24, 44100]);
});

test('WAV: fmt, data duration, LIST INFO and id3 chunk', async () => {
  const r = await read(wav({ rate: 48000, bits: 24, seconds: 1.5, info: { INAM: 'Wave title', IART: 'Wave artist' }, id3: id3v2([['TALB', txt('Wave album')]]) }));
  assert.deepEqual([r?.tech.codec, r?.tech.sampleRate, r?.tech.bitDepth, r?.tech.channels], ['pcm', 48000, 24, 2]);
  near(r?.tech.duration, 1.5);
  assert.equal(r?.tags.title, 'Wave title');
  assert.equal(r?.tags.album, 'Wave album');
});

test('AIFF and AIFC: 80-bit rate, frames, ID3 chunk wins over NAME', async () => {
  const r = await read(aiff({ rate: 48000, bits: 24, seconds: 2, name: 'name chunk', id3: id3v2([['TIT2', txt('id3 title')]]) }));
  assert.deepEqual([r?.tech.container, r?.tech.sampleRate, r?.tech.bitDepth], ['aiff', 48000, 24]);
  near(r?.tech.duration, 2);
  assert.equal(r?.tags.title, 'id3 title');
  const c = await read(aiff({ aifc: true, rate: 44100, name: 'only name' }));
  assert.equal(c?.tech.codec, 'pcm');
  assert.equal(c?.tags.title, 'only name');
});

test('WavPack and Monkeys Audio with APEv2 + ID3v1 tails', async () => {
  const tail = cat(apev2({ Title: 'APE title', Artist: 'APE artist', Track: '5/6', Year: '2001', 'Album Artist': 'AA', 'Cover Art (Front)': cat('c.png', [0], PNG) }), id3v1({ title: 'v1' }));
  const w = await read(wavpack({ rate: 96000, samples: 96000 * 3, bits: 24, tail }));
  assert.deepEqual([w?.tech.codec, w?.tech.lossless, w?.tech.sampleRate, w?.tech.bitDepth, w?.tech.channels], ['wavpack', true, 96000, 24, 2]);
  near(w?.tech.duration, 3);
  assert.equal(w?.tags.title, 'APE title');
  assert.equal(w?.tags.albumArtist, 'AA');
  assert.deepEqual([w?.tags.trackNo, w?.tags.year], [5, 2001]);
  assert.equal(w?.tags.pictures[0].mime, 'image/png');
  const m = await read(monkeys({ frames: 2, finalBlocks: 14472, tail }));
  assert.equal(m?.tech.codec, 'ape');
  near(m?.tech.duration, (73728 + 14472) / 44100);
  assert.equal(m?.tags.artist, 'APE artist');
});

test('a 50 MB file is read through a few small windows only', async () => {
  const size = 50 * 1024 * 1024;
  const head = flac({ comments: { TITLE: 'big' } });
  let reads = 0;
  const src = cachedSource(size, async (o, n) => {
    reads++;
    const out = new Uint8Array(Math.min(n, size - o));
    if (o < head.length) out.set(head.subarray(o, o + out.length));
    return out;
  });
  const r = await readTags(src);
  assert.equal(r?.tags.title, 'big');
  assert.ok(src.bytesRead() <= 256 * 1024, `read ${src.bytesRead()} bytes in ${reads} reads`);
  const big = mp3({ frames: 20 });
  const s2 = cachedSource(size, async (o, n) => {
    const out = new Uint8Array(Math.min(n, size - o));
    if (o < big.length) out.set(big.subarray(o, o + out.length));
    return out;
  });
  assert.equal((await readTags(s2))?.tech.codec, 'mp3');
  assert.ok(s2.bytesRead() <= 512 * 1024);
});
