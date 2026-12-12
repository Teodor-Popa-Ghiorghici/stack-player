/* Playback extras (B26): quick skip lengths (the face's seek keys and buttons use them) and
   speed with pitch kept. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'playback',
  version: 1,
  defaults: {
    /* seconds; one of src/shared/playback/skip.js SKIPS */
    skipShort: 5,
    skipLong: 30,
    /* the speed knob keeps the pitch (time-stretch) instead of moving it like a turntable */
    keepPitch: false,
  },
  migrations: {},
};
