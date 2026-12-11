/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'library',
  version: 1,
  defaults: {
    /* 'db': the real library (library.db); 'fake': the generated fixture, for UI work */
    source: 'db',
    /* rescan folders when files change while the app runs */
    watch: true,
    /* B10: the place the library screen opens on ('albums', 'tracks', 'artists' ...) */
    place: 'albums',
    /* B10: track lists' sort and columns */
    sort: 'artist',
    desc: false,
    columns: ['no', 'title', 'artist', 'album', 'year', 'duration', 'format'],
    /* B10: 'pending' shows "Where is your music?" once; 'done' after a pick or "start empty" */
    firstRun: 'pending',
  },
};
