/* Lyrics panel (B13). Font, size, colours and alignment belong to the theme; these are
   the listener's own choices. */

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'lyrics',
  version: 1,
  defaults: {
    /* [tr:] translation lines under each line */
    translation: true,
    /* plain (not synced) lyrics scroll with a gentle estimate from the song's progress */
    estimate: true,
    /* the panel's place for lines: 'auto' (singers on their sides), 'start', 'center' */
    align: 'auto',
  },
  migrations: {},
};
