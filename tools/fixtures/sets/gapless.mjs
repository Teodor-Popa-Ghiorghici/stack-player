/* Gapless set: one continuous 30 s signal cut into 3 tracks at sample positions that are
   not multiples of any codec's frame size (FLAC 4096, MP3 1152, AAC 1024, Opus 960,
   Vorbis 256/2048), encoded in every format the player must join without a seam. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gaplessSignal } from '../lib/signals.mjs';
import { encodeWav } from '../../listen/lib/wav.mjs';
import { run, pool, QUIET, EXACT } from '../lib/ffmpeg.mjs';

export const RATE = 44100;
export const SECONDS = 30;
export const CUTS = [441037, 882653];

/** ext, ffmpeg codec args, lossless? */
export const FORMATS = {
  wav: { ext: 'wav', args: null, lossless: true },
  aiff: { ext: 'aiff', args: ['-c:a', 'pcm_s16be'], lossless: true },
  flac: { ext: 'flac', args: ['-c:a', 'flac', '-compression_level', '5'], lossless: true },
  alac: { ext: 'm4a', args: ['-c:a', 'alac'], lossless: true },
  wavpack: { ext: 'wv', args: ['-c:a', 'wavpack'], lossless: true },
  /* LAME writes its Xing/LAME header with encoder delay and padding (gapless info) */
  mp3: { ext: 'mp3', args: ['-c:a', 'libmp3lame', '-b:a', '256k', '-write_xing', '1', '-id3v2_version', '0', '-write_id3v1', '0'], lossless: false },
  /* ffmpeg stores AAC priming as an MP4 edit list; it cannot write the iTunSMPB atom */
  aac: { ext: 'm4a', args: ['-c:a', 'aac', '-b:a', '256k'], lossless: false },
  opus: { ext: 'opus', args: ['-c:a', 'libopus', '-b:a', '160k'], lossless: false, rate: 48000 },
  vorbis: { ext: 'ogg', args: ['-c:a', 'libvorbis', '-q:a', '6'], lossless: false },
};

/** @param {string} dir */
export async function build(dir) {
  const ref = gaplessSignal(RATE, SECONDS);
  writeFileSync(join(dir, 'reference.wav'), encodeWav(ref, 's16'));
  const bounds = [0, ...CUTS, ref.channels[0].length];
  const src = join(dir, 'src');
  mkdirSync(src, { recursive: true });
  const parts = [1, 2, 3].map((n) => join(src, `0${n}.wav`));
  parts.forEach((p, i) =>
    writeFileSync(p, encodeWav({ sampleRate: RATE, channels: ref.channels.map((c) => c.subarray(bounds[i], bounds[i + 1])) }, 's16')),
  );
  /** @type {(() => Promise<unknown>)[]} */
  const jobs = [];
  for (const [name, f] of Object.entries(FORMATS)) {
    mkdirSync(join(dir, name), { recursive: true });
    parts.forEach((p, i) => {
      const out = join(dir, name, `0${i + 1}.${f.ext}`);
      if (!f.args) jobs.push(async () => writeFileSync(out, encodeWav({ sampleRate: RATE, channels: ref.channels.map((c) => c.subarray(bounds[i], bounds[i + 1])) }, 's16')));
      else jobs.push(() => run([...QUIET, '-i', p, ...EXACT, ...f.args, out]));
    });
  }
  await pool(jobs);
  return {
    reference: 'reference.wav',
    sampleRate: RATE,
    frames: ref.channels[0].length,
    cuts: CUTS,
    formats: Object.fromEntries(
      Object.entries(FORMATS).map(([k, f]) => [k, { files: [1, 2, 3].map((n) => `${k}/0${n}.${f.ext}`), lossless: f.lossless, sampleRate: f.rate || RATE }]),
    ),
  };
}
