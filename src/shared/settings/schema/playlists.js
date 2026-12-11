/* Playlists, shuffle, sleep timer, resume and the listening log (B16). Playlists
   themselves live in library.db (they hold track ids); these are preferences. */

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'playlists',
  version: 1,
  defaults: {
    /* 'off' | 'tracks' (no repeats) | 'albums' (whole albums) | 'together' (albums kept
       together, tracks shuffled inside) | 'rated' (higher ratings tend to come first) */
    shuffle: 'off',
    /* seconds of fade before the sleep timer stops the music */
    sleepFade: 10,
    /* tracks at least this many minutes long remember where they were left */
    resumeMinutes: 20,
    /* keep a local listening log (plays, for history, smart playlists and the year in review) */
    log: true,
    /* places pinned at the top of the sidebar: [{place, name}] */
    pinned: [],
    /* playlist folders shown closed in the sidebar (ids) */
    collapsed: [],
  },
  migrations: {},
};
