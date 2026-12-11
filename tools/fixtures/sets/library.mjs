/* A generated library for scale tests: N tiny silent files (default 200, --tracks 20000)
   with varied tags from the fake-library generator. Two templates are encoded once;
   each track is a template with its own tag written in JS (no ffmpeg per file). */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { makeFakeLibraryData, rng } from '../library-fake.mjs';
import { encodeWav } from '../../listen/lib/wav.mjs';
import { silence } from '../lib/signals.mjs';
import { run, pool, QUIET, EXACT } from '../lib/ffmpeg.mjs';
import { parseFlac, writeFlac } from '../lib/flacmeta.mjs';
import { toVorbis, toId3 } from '../lib/tagmodel.mjs';
import { id3v2 } from '../lib/id3.mjs';

const KEYS = ['C', 'Am', 'G', 'Em', 'D', 'F#m', 'Bb', 'Gm'];
const MOODS = ['Calm', 'Bright', 'Dark', 'Driving', 'Warm'];
/* keeps Windows happy: no reserved characters in generated folder and file names */
const safe = (/** @type {string} */ s) => s.replace(/[<>:"\\|?*]/g, '_');

/** @param {string} dir @param {{tracks: number}} opts */
export async function build(dir, opts) {
  const src = join(dir, '..', 'library-src');
  mkdirSync(src, { recursive: true });
  const wav = join(src, 'silence.wav');
  writeFileSync(wav, encodeWav(silence(44100, 0.5, 2), 's16'));
  const flacT = join(src, 'silence.flac');
  const mp3T = join(src, 'silence.mp3');
  await pool([
    () => run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'flac', flacT]),
    () => run([...QUIET, '-i', wav, ...EXACT, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '32k', '-id3v2_version', '0', '-write_id3v1', '0', mp3T]),
  ]);
  const flac = parseFlac(readFileSync(flacT));
  const mp3 = readFileSync(mp3T);
  const { tracks } = makeFakeLibraryData(opts.tracks, 7);
  const r = rng(99);
  const seen = new Set();
  const out = [];
  for (const t of tracks) {
    const ext = t.codec === 'flac' ? 'flac' : 'mp3';
    let rel = safe(t.path.replace(/^\/music\//, '').replace(/\.[a-z0-9]+$/, `.${ext}`));
    if (seen.has(rel.toLowerCase())) rel = rel.replace(/\.(\w+)$/, ` ${t.id}.$1`);
    seen.add(rel.toLowerCase());
    /** @type {import('../lib/tagmodel.mjs').Tags} */
    const tags = {
      title: t.title,
      artist: t.artist,
      album: t.album,
      albumArtist: r() < 0.9 ? t.artist : 'Various Artists',
      trackNo: t.trackNo,
      discNo: t.discNo,
      date: String(t.year),
      genre: t.genre,
      ...(r() < 0.3 ? { composer: `${t.artist.split(' ')[0]} Composer` } : {}),
      ...(r() < 0.4 ? { bpm: 70 + Math.floor(r() * 110), key: KEYS[Math.floor(r() * KEYS.length)] } : {}),
      ...(r() < 0.2 ? { mood: MOODS[Math.floor(r() * MOODS.length)] } : {}),
      ...(r() < 0.5 ? { replayGain: { trackGain: Math.round((-12 + r() * 10) * 100) / 100, trackPeak: 0.5 + r() * 0.5 } } : {}),
    };
    const file = join(dir, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, ext === 'flac' ? writeFlac(flac, toVorbis(tags)) : Buffer.concat([id3v2(toId3(tags), 0), mp3]));
    out.push({ id: t.id, path: rel, tags });
  }
  return { count: out.length, templateSeconds: 0.5, tracks: out };
}
