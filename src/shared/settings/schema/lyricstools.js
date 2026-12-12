/* Lyrics tools (B15): the AI prompt workflow, .lrc folder import and tap-to-sync. */

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'lyricstools',
  version: 1,
  defaults: {
    /* where saved lyrics go: 'music' (an .lrc beside the song, read by other players too)
       or 'store' (the app's own lyrics folder, for read-only music folders) */
    saveTo: 'music',
    /* the AI prompt asks for the lyrics ('lyrics') or only where synced lyrics are ('sources') */
    mode: 'lyrics',
    /* tap-to-sync stamps each word instead of each line */
    tapWords: false,
  },
  migrations: {},
};
