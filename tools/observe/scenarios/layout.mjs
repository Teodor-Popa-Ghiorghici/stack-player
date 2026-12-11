/* B19: the O1 tour of every layout preset. `npm run observe -- layout [--size 1920x1080]
   [--scale 1.5]`: a fake library and a playing disc, then each preset shot with its words
   checked (src/renderer/labels/check.js), and edit mode once over the Hi-Fi Rack. */
import { makeFakeLibraryData } from '../../fixtures/library-fake.mjs';
import { PRESET_IDS } from '../../../src/shared/layout/presets.js';

const shot = (/** @type {string} */ label) => [{ sleep: 500 }, { screenshot: label }, { evaluate: 'window.__stack.checkWords(0.4)', label: `words: ${label}` }];

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'layout',
  steps: () => [
    { sleep: 300, label: 'settle after ready' },
    { command: 'firstrun.start-empty', optional: true },
    { evaluate: 'window.__stack.layout', label: 'layout mounted' },
    { command: 'legacy.load-fake-library', args: makeFakeLibraryData(60) },
    { command: 'face.play-disc', args: { i: 0, order: [0, 1, 2, 3] } },
    ...PRESET_IDS.flatMap((/** @type {string} */ id) => [{ command: 'layout.preset', args: id }, ...shot(`preset-${id}`)]),
    { command: 'layout.preset', args: 'hifi-rack' },
    { command: 'layout.edit' },
    { command: 'layout.select', args: 'play' },
    ...shot('edit-mode'),
    { command: 'layout.close' },
  ],
};
