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

export const SUITES = ['tap', 'decode', 'gapless', 'loudness', 'dsp', 'eq', 'native'];

/* Tracked gaps of the app's decode path: a row whose every problem matches an entry
   prints "known" instead of failing. B04 listed Chromium decodeAudioData's (no ALAC, AIFF or
   WavPack; 16-bit not bit-exact; AAC end trim off by 8); B09's FFmpeg sidecar fixed them
   all, so the list is empty and the suites enforce every row. Shape:
   { match: /^decode:name$/, problem: /^residual .../, owner: 'B##', why: '...' } */
/** @type {{match: RegExp, problem: RegExp, owner: string, why: string}[]} */
export const KNOWN = [];

/** @param {string} root @param {import('playwright').Page} page @param {typeof KNOWN} [known] @returns {SuiteCtx} */
export function makeCtx(root, page, known = KNOWN) {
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
      const k = known.find((x) => x.match.test(id) && problems.every((p) => x.problem.test(p)));
      return k ? `known (${k.owner}, ${k.why}): ${text}` : `FAIL ${text}`;
    },
  };
}
