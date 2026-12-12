/* What the probes play and scan, generated once and reused (artifacts/ is gitignored):
   three 30 s pink-noise FLACs for the playback probes (one tone library, no real music),
   a lyrics file for the lyrics-panel CPU state, and the 20,000-file tagged library the
   speed budgets are defined against. */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pinkNoise } from '../../fixtures/lib/signals.mjs';
import { writeFlac16 } from './flacwrite.mjs';
import { makeLibrary } from '../../../src/main/library/testlib.js';
import { ROOT } from '../../observe/lib/runner.mjs';

const base = join(ROOT, 'artifacts', 'perf-material');
export const SCALE_TRACKS = 20000;

const stamp = (/** @type {number} */ s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;
/** An LRC with a word-timed line every 1.5 s for a track of `seconds`. @param {number} seconds */
export function lrc(seconds) {
  const out = ['[ti:Perf]', '[ar:Perf]'];
  const words = ['paper', 'lanterns', 'over', 'the', 'harbour'];
  for (let t = 1, i = 0; t < seconds - 2; t += 1.5, i++) {
    out.push(`[${stamp(t)}]${words.map((w, k) => `<${stamp(t + k * 0.28)}>${w}${i}`).join(' ')}`);
  }
  return out.join('\n') + '\n';
}

/** A folder of three tracks (the first has lyrics beside it). @returns {string} */
export function toneLibrary() {
  const dir = join(base, 'tones');
  if (existsSync(join(dir, '03 Third.flac'))) return dir;
  mkdirSync(dir, { recursive: true });
  ['01 First', '02 Second', '03 Third'].forEach((name, i) => {
    const pink = pinkNoise(44100, 30, -14, 11 + i);
    const pcm = pink.channels.map((c) => Int16Array.from(c, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)))));
    writeFileSync(join(dir, `${name}.flac`), writeFlac16(pcm));
  });
  writeFileSync(join(dir, '01 First.lrc'), lrc(30));
  return dir;
}

/** The 20,000-file library folder. @returns {Promise<string>} */
export async function scaleLibrary() {
  const dir = join(base, `library-${SCALE_TRACKS}`);
  mkdirSync(dir, { recursive: true });
  if (readdirSync(dir).length) return dir;
  await makeLibrary(dir, SCALE_TRACKS);
  return dir;
}
