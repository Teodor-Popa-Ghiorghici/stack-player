/* Suite registry and the context every suite gets. */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @typedef {object} SuiteCtx
 * @property {import('playwright').Page} page
 * @property {string} fixtures   fixtures/ folder
 * @property {string} artifacts  where failing suites save residual WAVs
 * @property {(set: string) => any} manifest
 * @property {(id: string, problems: string[]) => string} known   'FAIL ...', or 'known ...'
 *   when a KNOWN entry covers every problem
 */

export const SUITES = ['tap', 'decode', 'gapless', 'loudness', 'dsp'];

/* Gaps of the current decode path (Chromium decodeAudioData, what LegacyEngine plays)
   that B09's FFmpeg sidecar removes. Listed so the suites stay green while still printing
   every one of them; delete an entry when its prompt lands and the suite enforces it.
   An entry covers a row only when each of the row's problems matches its `problem`, so
   a new failure on a known file still fails. */
export const KNOWN = [
  { match: /^(decode|gapless):(alac|aiff|wavpack)$/, problem: /^unsupported$/, owner: 'B09', why: 'Chromium cannot decode it' },
  /* AudioBus int16 conversion divides positive samples by 32767: about -105 dBFS residual */
  { match: /^(decode|gapless):(wav|flac|(sweep|impulse)-\d+-16\.wav)$/, problem: /^residual -1[0-3]\d\.\d dB$/, owner: 'B09', why: '16-bit not bit-exact' },
  /* track 3 of the AAC set decodes 8 samples short (the other two are exact): either
     ffmpeg's edit list or Chromium's trim; B09 decodes with ffmpeg and settles it */
  { match: /^gapless:aac$/, problem: /^length -8$/, owner: 'B09', why: 'AAC end trim off by 8 samples' },
];

/** @param {string} root @param {import('playwright').Page} page @returns {SuiteCtx} */
export function makeCtx(root, page) {
  const fixtures = join(root, 'fixtures');
  return {
    page,
    fixtures,
    artifacts: join(root, 'artifacts', 'listen'),
    manifest(set) {
      const p = join(fixtures, set, 'manifest.json');
      if (!existsSync(p)) throw new Error(`fixtures/${set} missing: run npm run fixtures`);
      return JSON.parse(readFileSync(p, 'utf8'));
    },
    known(id, problems) {
      const text = problems.join('; ');
      const k = KNOWN.find((x) => x.match.test(id) && problems.every((p) => x.problem.test(p)));
      return k ? `known (${k.owner}, ${k.why}): ${text}` : `FAIL ${text}`;
    },
  };
}
