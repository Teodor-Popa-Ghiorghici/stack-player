/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'library',
  version: 1,
  defaults: {
    /* 'db': the real library (library.db); 'fake': the generated fixture, for UI work */
    source: 'db',
    /* rescan folders when files change while the app runs */
    watch: true,
  },
};
