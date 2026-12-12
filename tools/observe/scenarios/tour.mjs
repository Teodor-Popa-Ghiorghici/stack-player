/* Every view and dialog that exists today: the home screen, then each command named
   view.* or dialog.* (as areas land, the tour grows by itself). Dialogs are closed with
   Escape so the next view starts clean. */

import { axeExpression } from '../lib/axe.mjs';

/* B22: axe after every screenshot; a serious or critical violation fails the step */
const AXE = axeExpression(true);
const axe = (/** @type {string} */ view) => ({ evaluate: AXE, label: `axe ${view}` });

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'tour',
  steps: ({ commandIds }) => [
    { sleep: 300, label: 'settle after ready' },
    /* B10: a new profile opens on "Where is your music?"; the tour starts empty */
    { command: 'firstrun.start-empty', optional: true },
    { screenshot: 'home' },
    axe('home'),
    ...commandIds
      .filter((id) => /^(view|dialog)\./.test(id))
      .flatMap((id) => [
        { command: id },
        { sleep: 250 },
        { screenshot: id.replace(/[^\w-]+/g, '-') },
        axe(id),
        ...(id.startsWith('dialog.') ? [{ key: 'Escape' }] : []),
      ]),
    /* B02's rack face switches PLAYER / LIBRARY through one command */
    ...(commandIds.includes('face.tab')
      ? [
          { command: 'face.tab', args: 'library' },
          { sleep: 250 },
          { screenshot: 'face-library' },
          axe('face-library'),
          { command: 'face.tab', args: 'player' },
        ]
      : []),
  ],
};
