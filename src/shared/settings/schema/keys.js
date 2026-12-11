/* Keys (B11). The bindings themselves live in keys.json beside settings.json, so they can
   be copied between machines on their own; only switches live here. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'keys',
  version: 1,
  defaults: {
    /* global hotkeys reach the player while another app has focus: off unless asked for */
    global: false,
  },
};
