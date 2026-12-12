/* Accessibility (B22). The UI scale is a zoom of the whole window (75-200 %); the Tab key
   moves focus by default, as every other program does ('screens' gives back the gift's
   PLAYER / LIBRARY toggle); motion follows the system unless the user says otherwise. */

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'a11y',
  version: 1,
  defaults: {
    /* percent; see src/shared/a11y/scale.js SCALES */
    scale: 100,
    /* 'focus' | 'screens' */
    tabKey: 'focus',
    /* 'system' | 'reduce' | 'full' */
    motion: 'system',
    /* polite "now playing" on a track change (never per lyric line) */
    announce: true,
  },
  migrations: {},
};
