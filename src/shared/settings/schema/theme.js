/* Themes (B18). The theme itself is data (themes/ and <userData>/themes/); these are only
   which one is worn and whether the album colour follows the theme or the user. */

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'theme',
  version: 1,
  defaults: {
    id: 'holytron-rack',
    /* 'theme' follows the theme's albumColour; off | accents | full | blurred override it */
    albumColour: 'theme',
  },
  migrations: {},
};
