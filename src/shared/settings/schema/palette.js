/* The command palette (B11). */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'palette',
  version: 1,
  defaults: {
    /* item keys ('cmd:player.next', 'album:<id>' ...), most recent first, at most 20 */
    recent: [],
  },
};
