/* Loudness set: pink noise at -23, -14 and -9 LUFS, untagged and with ReplayGain 2.0
   tags (reference -18 LUFS; the three files form one album), as FLAC and MP3. */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pinkNoise } from '../lib/signals.mjs';
import { encodeWav } from '../../listen/lib/wav.mjs';
import { integratedLufs } from '../../listen/lib/loudness.mjs';
import { run, pool, QUIET, EXACT } from '../lib/ffmpeg.mjs';
import { parseFlac, writeFlac } from '../lib/flacmeta.mjs';
import { toVorbis, toId3 } from '../lib/tagmodel.mjs';
import { id3v2 } from '../lib/id3.mjs';

export const TARGETS = [-23, -14, -9];
const RATE = 44100;

/** @param {string} dir */
export async function build(dir) {
  const src = join(dir, 'src');
  mkdirSync(src, { recursive: true });
  const sigs = TARGETS.map((t, i) => pinkNoise(RATE, 10, t, 100 + i));
  const album = integratedLufs({ sampleRate: RATE, channels: [0, 1].map((c) => concat(sigs.map((s) => s.channels[c]))) });
  const albumPeak = Math.max(...sigs.map(peak));
  const tracks = TARGETS.map((t, i) => ({
    target: t,
    name: `pink${t}`,
    lufs: integratedLufs(sigs[i]),
    tags: {
      title: `Pink noise ${t} LUFS`,
      artist: 'Stack Fixtures',
      album: 'Loudness Set',
      trackNo: i + 1,
      trackTotal: TARGETS.length,
      replayGain: { trackGain: -18 - integratedLufs(sigs[i]), trackPeak: peak(sigs[i]), albumGain: -18 - album, albumPeak },
    },
  }));
  await pool(
    tracks.map((tr, i) => async () => {
      const wav = join(src, `${tr.name}.wav`);
      writeFileSync(wav, encodeWav(sigs[i], 's16'));
      const flac = join(dir, `${tr.name}.flac`);
      const mp3 = join(dir, `${tr.name}.mp3`);
      await run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'flac', flac]);
      await run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'libmp3lame', '-b:a', '320k', '-id3v2_version', '0', '-write_id3v1', '0', mp3]);
      const { replayGain, ...plain } = tr.tags;
      const f = parseFlac(readFileSync(flac));
      writeFileSync(flac, writeFlac(f, toVorbis(plain)));
      writeFileSync(join(dir, `${tr.name}-rg.flac`), writeFlac(f, toVorbis(tr.tags)));
      const audio = readFileSync(mp3);
      writeFileSync(mp3, Buffer.concat([id3v2(toId3(plain)), audio]));
      writeFileSync(join(dir, `${tr.name}-rg.mp3`), Buffer.concat([id3v2(toId3(tr.tags)), audio]));
    }),
  );
  return { albumLufs: album, albumPeak, tracks: tracks.map(({ tags, ...t }) => ({ ...t, replayGain: tags.replayGain, files: [`${t.name}.flac`, `${t.name}-rg.flac`, `${t.name}.mp3`, `${t.name}-rg.mp3`] })) };
}

/** @param {Float32Array[]} parts */
function concat(parts) {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** @param {{channels: Float32Array[]}} a */
const peak = (a) => Math.max(...a.channels.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
