/* Fun (B26): interface sounds (off unless the listener wants them) and their volume. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'fun',
  version: 1,
  defaults: {
    sounds: false,
    /* 0..1 */
    soundVolume: 0.4,
  },
  migrations: {},
};
