/* Looks (B26): the theme schedule and its rules, the birthday, and fonts per role. The
   worn theme itself stays theme.id; these only decide when it changes by itself. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'looks',
  version: 1,
  defaults: {
    /* 'off' | 'system' (follow the OS light or dark mode) | 'time' (light by day, dark by night) */
    mode: 'off',
    light: 'paper-light',
    dark: 'studio-dark',
    /* 'HH:MM', local time */
    dayStart: '07:00',
    nightStart: '19:00',
    /* album id -> theme id, worn while that album plays */
    albums: {},
    /* 'MM-DD' ('' off): on that day the app wears birthdayTheme and says so */
    birthday: '',
    birthdayTheme: 'sixteen-colours',
    /* role -> installed font family ('' = the theme's) */
    fonts: { ui: '', overlay: '', lyrics: '' },
  },
  migrations: {},
};
