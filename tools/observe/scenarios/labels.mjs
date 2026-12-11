/* B14: every screen in a pseudo-locale, measured. `npm run observe -- labels` (en-XA,
   accented and 40 % longer) or `-- labels --set app.lang=ar-XB` style runs. After each
   screen, __stack.checkWords() measures every visible word outside the user's data: a
   word cut by a clipping box, a plain English word that never went through t(), or a
   face label condensed below 40 % of its width fails the step (src/renderer/labels/check.js). */
import { makeFakeLibraryData } from '../../fixtures/library-fake.mjs';

const check = (/** @type {string} */ label) => [{ sleep: 350 }, { screenshot: label }, { evaluate: 'window.__stack.checkWords(0.4)', label: `words: ${label}` }];
const PLACES = ['albums', 'artists', 'genres', 'tracks', 'folders', 'queue'];

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'labels',
  steps: ({ commandIds }) => {
    const data = makeFakeLibraryData(120);
    const has = (/** @type {string} */ id) => commandIds.includes(id);
    return [
      { sleep: 300, label: 'settle after ready' },
      { command: 'firstrun.start-empty', optional: true },
      { command: 'legacy.load-fake-library', args: data },
      { command: 'labels.set-language', args: 'en-XA' },
      ...check('face'),
      { command: 'face.loudness' },
      ...check('face-note'),
      { command: 'face.show-library' },
      ...PLACES.flatMap((p) => [{ command: 'library.show', args: p }, ...check(`library-${p}`)]),
      { command: 'library.open', args: 0 },
      ...check('library-open'),
      ...(has('keys.edit') ? [{ command: 'keys.edit' }, ...check('keys-editor'), { command: 'keys.close' }] : []),
      ...(has('palette.open') ? [{ command: 'palette.open' }, ...check('palette'), { command: 'palette.close' }] : []),
      { command: 'labels.language' },
      ...check('language-picker'),
      { command: 'labels.menu', args: { key: 'face:chin.load', x: 200, y: 200 } },
      ...check('label-menu'),
      { command: 'labels.rename', args: { key: 'face:chin.load', x: 200, y: 200 } },
      ...check('rename'),
      { command: 'labels.close' },
      { command: 'face.show-player' },
      { command: 'labels.set-language', args: 'ar-XB' },
      ...check('rtl-face'),
      { command: 'face.show-library' },
      ...check('rtl-library'),
    ];
  },
};
