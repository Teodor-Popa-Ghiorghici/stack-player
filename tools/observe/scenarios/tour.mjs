/* Every view and dialog that exists today: the home screen, then each command named
   view.* or dialog.* (as areas land, the tour grows by itself). Dialogs are closed with
   Escape so the next view starts clean. */

/** @type {import('../lib/scenario.mjs').Scenario} */
export default {
  name: 'tour',
  steps: ({ commandIds }) => [
    { sleep: 300, label: 'settle after ready' },
    { screenshot: 'home' },
    ...commandIds
      .filter((id) => /^(view|dialog)\./.test(id))
      .flatMap((id) => [
        { command: id },
        { sleep: 250 },
        { screenshot: id.replace(/[^\w-]+/g, '-') },
        ...(id.startsWith('dialog.') ? [{ key: 'Escape' }] : []),
      ]),
  ],
};
