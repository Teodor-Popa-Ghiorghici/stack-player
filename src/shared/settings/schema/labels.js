/* Languages and labels (B14). The language itself is app.lang; personal labels live in
   labels.json, not here (they are words, not settings). */

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'labels',
  version: 1,
  defaults: {
    /* list the pseudo-locales (en-XA, ar-XB) in the language picker: for translators */
    pseudo: false,
  },
  migrations: {},
};
