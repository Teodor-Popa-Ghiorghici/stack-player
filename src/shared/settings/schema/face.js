/* The rack face and the legacy library tab (B02). Knob positions other than the volume
   start where the gift's did each time, as they always have. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'face',
  version: 1,
  defaults: {
    vol: 0.7,
    repeat: 0,
    shuffle: false,
    fade: true,
    auto: true,
    tab: 'player',
    view: 'list',
    /* disc id -> eight band gains, saved with SAVE on the chin */
    discEq: {},
  },
};
