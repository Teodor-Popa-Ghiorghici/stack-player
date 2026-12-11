/* The playback engine (B09). The face's FADE switch turns crossfading on and off; these
   say how. An album played in track order always joins gapless. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'engine',
  version: 1,
  defaults: {
    /* 'fixed': equal-power overlap of crossfadeSeconds; 'smart': the same, after dropping
       the silence at the end of one track and the start of the next */
    crossfade: 'fixed',
    /* 0.5 to 12; the gift's 1.6 s */
    crossfadeSeconds: 1.6,
    /* output device id; '' is the system default */
    device: '',
  },
};
