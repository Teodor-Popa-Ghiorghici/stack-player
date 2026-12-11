/* B18: the O1 tour in every starter theme. `npm run observe -- themes`: a fake library, then
   for each theme in themes/index.json the face, the library and (once) the theme editor,
   each shot and its words checked (src/renderer/labels/check.js). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeFakeLibraryData } from '../../fixtures/library-fake.mjs';

const THEMES = JSON.parse(readFileSync(fileURLToPath(new URL('../../../themes/index.json', import.meta.url)), 'utf8')).themes;
const shot = (/** @type {string} */ label) => [{ sleep: 400 }, { screenshot: label }, { evaluate: 'window.__stack.checkWords(0.4)', label: `words: ${label}` }];

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'themes',
  steps: () => [
    { sleep: 300, label: 'settle after ready' },
    { command: 'firstrun.start-empty', optional: true },
    { evaluate: 'window.__stack.theme', label: 'themes loaded' },
    { command: 'legacy.load-fake-library', args: makeFakeLibraryData(60) },
    ...THEMES.flatMap((/** @type {string} */ id) => [
      { command: 'theme.set', args: id },
      { command: 'face.show-player' },
      ...shot(`${id}-face`),
      { command: 'face.show-library' },
      ...shot(`${id}-library`),
    ]),
    { command: 'face.show-player' },
    { command: 'theme.set', args: 'studio-dark' },
    { command: 'dialog.theme' },
    ...shot('editor'),
    { command: 'theme.close' },
    { command: 'theme.set', args: 'holytron-rack' },
  ],
};
