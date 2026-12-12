/* Loudness and clipping (B12): ReplayGain, automatic headroom, the output limiter and the
   background loudness scan of untagged tracks. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'loudness',
  version: 1,
  defaults: {
    /* 'off' | 'track' | 'album' | 'auto' (album gain while a whole album plays in order,
       track gain otherwise) */
    mode: 'auto',
    /* dB added to tagged or measured gain (-15 to +15) */
    preamp: 0,
    /* dB for tracks with no gain at all (-15 to +15) */
    untagged: 0,
    /* lower the gain so a track's peak stays at full scale */
    preventClipping: true,
    /* lower the level by the tone controls' highest boost (EQ, BASS, LOUD) */
    headroom: true,
    /* the true-peak limiter (-1 dBTP) before the output */
    limiter: true,
    /* measure tracks without gain tags in the background */
    scan: true,
  },
  migrations: {},
};
