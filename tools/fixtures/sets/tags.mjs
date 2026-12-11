/* Tag fixtures: every field of the roadmap's full tag model in FLAC, MP3, M4A, Ogg Vorbis
   and Opus; embedded lyrics (FLAC/Vorbis LYRICS, ID3 USLT + SYLT, MP4 ©lyr); covers
   (embedded and folder.jpg); sidecar .lrc and enhanced .lrc. All text is invented. */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gaplessSignal } from '../lib/signals.mjs';
import { encodeWav } from '../../listen/lib/wav.mjs';
import { run, pool, QUIET, EXACT } from '../lib/ffmpeg.mjs';
import { parseFlac, writeFlac } from '../lib/flacmeta.mjs';
import { toVorbis, toId3, toMp4Args } from '../lib/tagmodel.mjs';
import { id3v2 } from '../lib/id3.mjs';
import { ppm } from '../lib/image.mjs';
import { LINES, plain, lrc, enhancedLrc } from '../lib/lyrics.mjs';

/** @type {import('../lib/tagmodel.mjs').Tags} */
export const FULL = {
  title: 'Lanterns (Night Version)',
  artist: 'Cobalt Harbour feat. Kōri',
  album: 'Signals & Static',
  albumArtist: 'Cobalt Harbour',
  trackNo: 3,
  trackTotal: 11,
  discNo: 1,
  discTotal: 2,
  date: '2019-04-12',
  genre: 'Electronic',
  composer: 'Ăstra Velvet',
  conductor: 'N. Nordlys',
  bpm: 122,
  key: 'Am',
  mood: 'Calm',
  comment: 'Fixture: every field of the full tag model',
  label: 'Paper Orchard Records',
  isrc: 'XXA001900003',
  compilation: true,
  artistSort: 'Cobalt Harbour',
  albumSort: 'Signals and Static',
  albumArtistSort: 'Cobalt Harbour',
  titleSort: 'Lanterns',
  replayGain: { trackGain: -6.42, trackPeak: 0.988, albumGain: -5.9, albumPeak: 0.999 },
  lyrics: plain(),
};

/** @param {string} dir */
export async function build(dir) {
  const src = join(dir, 'src');
  mkdirSync(src, { recursive: true });
  const wav = join(src, 'tone.wav');
  writeFileSync(wav, encodeWav(gaplessSignal(44100, 3), 's16'));
  writeFileSync(join(src, 'cover.ppm'), ppm(300, 300, [20, 40, 90], [220, 140, 40]));
  writeFileSync(join(src, 'folder.ppm'), ppm(200, 200, [30, 90, 50], [240, 230, 200]));
  await pool([
    () => run([...QUIET, '-i', join(src, 'cover.ppm'), '-frames:v', '1', join(dir, 'cover.png')]),
    () => run([...QUIET, '-i', join(src, 'cover.ppm'), '-frames:v', '1', '-q:v', '3', join(dir, 'cover.jpg')]),
    () => run([...QUIET, '-i', join(src, 'folder.ppm'), '-frames:v', '1', '-q:v', '3', join(dir, 'folder.jpg')]),
    () => run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'flac', join(src, 'base.flac')]),
    () => run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'libmp3lame', '-b:a', '192k', '-id3v2_version', '0', '-write_id3v1', '0', join(src, 'base.mp3')]),
    () => run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'libvorbis', ...vorbisArgs(), join(dir, 'full.ogg')]),
    () => run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'libopus', ...vorbisArgs(), join(dir, 'full.opus')]),
  ]);
  const cover = { mime: 'image/jpeg', data: readFileSync(join(dir, 'cover.jpg')), width: 300, height: 300 };
  const base = parseFlac(readFileSync(join(src, 'base.flac')));
  writeFileSync(join(dir, 'full.flac'), writeFlac(base, toVorbis(FULL), cover));
  const meta = { title: FULL.title, artist: FULL.artist };
  for (const [name, text] of [['sidecar', lrc(meta)], ['enhanced', enhancedLrc(meta)]]) {
    const { lyrics, ...noLyrics } = FULL;
    writeFileSync(join(dir, `${name}.flac`), writeFlac(base, toVorbis({ ...noLyrics, title: `${FULL.title} (${name})` })));
    writeFileSync(join(dir, `${name}.lrc`), text);
  }
  const id3 = id3v2([
    ...toId3(FULL),
    { id: 'USLT', lang: 'eng', desc: '', text: plain() },
    { id: 'SYLT', lang: 'eng', desc: '', lines: LINES },
    { id: 'APIC', mime: 'image/jpeg', desc: 'Front cover', data: cover.data },
  ]);
  writeFileSync(join(dir, 'full.mp3'), Buffer.concat([id3, readFileSync(join(src, 'base.mp3'))]));
  await run([...QUIET, '-i', wav, '-i', join(dir, 'cover.jpg'), '-map', '0:a', '-map', '1:v', ...EXACT,
    '-c:a', 'aac', '-b:a', '160k', '-c:v', 'copy', '-disposition:v', 'attached_pic', ...toMp4Args(FULL), join(dir, 'full.m4a')]); // prettier-ignore
  return {
    tags: FULL,
    synced: LINES,
    files: {
      'full.flac': { lyrics: 'LYRICS', cover: 'PICTURE' },
      'full.mp3': { lyrics: 'USLT + SYLT', cover: 'APIC', replayGain: 'TXXX' },
      'full.m4a': { lyrics: '©lyr', cover: 'covr', missing: ['conductor', 'bpm', 'key', 'mood', 'label', 'isrc', 'replayGain', 'sort names'] },
      'full.ogg': { lyrics: 'LYRICS', cover: 'none' },
      'full.opus': { lyrics: 'LYRICS', cover: 'none' },
      'sidecar.flac': { lyrics: 'sidecar.lrc' },
      'enhanced.flac': { lyrics: 'enhanced.lrc (word timings)' },
    },
    folderCover: 'folder.jpg',
  };
}

/* Vorbis/Opus comments through ffmpeg: same field names as FLAC */
const vorbisArgs = () => toVorbis(FULL).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
