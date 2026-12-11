/* Silence-edged tracks for smart crossfade (1 s lead silence, 2 s tail fade) and the
   "hot" track whose intersample peaks reach +3 dBTP while samples stay at 0 dBFS. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { edged, hot } from '../lib/signals.mjs';
import { encodeWav } from '../../listen/lib/wav.mjs';
import { truePeakDb } from '../../listen/lib/level.mjs';
import { run, pool, QUIET, EXACT } from '../lib/ffmpeg.mjs';

const RATE = 44100;

/** @param {string} dir */
export async function build(dir) {
  const src = join(dir, 'src');
  mkdirSync(src, { recursive: true });
  const edges = [
    { name: 'edge-a', freq: 440 },
    { name: 'edge-b', freq: 660 },
  ].map((e) => ({ ...e, ...edged(RATE, 8, e.freq) }));
  const h = hot(RATE, 6);
  writeFileSync(join(dir, 'hot.wav'), encodeWav(h, 'f32'));
  await pool([
    ...edges.map((e) => async () => {
      const wav = join(src, `${e.name}.wav`);
      writeFileSync(wav, encodeWav(e.audio, 's16'));
      await run([...QUIET, '-i', wav, ...EXACT, '-c:a', 'flac', join(dir, `${e.name}.flac`)]);
    }),
    async () => void (await run([...QUIET, '-i', join(dir, 'hot.wav'), ...EXACT, '-c:a', 'flac', '-sample_fmt', 's16', join(dir, 'hot.flac')])),
  ]);
  return {
    edges: edges.map((e) => ({ file: `${e.name}.flac`, freq: e.freq, sampleRate: RATE, leadSilence: e.leadSamples / RATE, tailFadeStart: e.fadeStart / RATE, seconds: 8 })),
    hot: { files: ['hot.wav', 'hot.flac'], samplePeakDb: 0, truePeakDb: truePeakDb(h.channels) },
  };
}
