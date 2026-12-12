/* Parametric EQ (B17): profiles of bands (AutoEq imports, hand-made curves), which one
   plays where (per output device, per album, per genre), and the stereo tools that sit
   with the EQ (crossfeed, channel swap, polarity). The face's 8 knobs stay in face.* and
   the engine; they are the graphic view of this EQ. */
/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'eq',
  version: 1,
  defaults: {
    /* the parametric profile in circuit (the knobs have their own EQ switch on the face) */
    on: true,
    /* the profile used when no device, album or genre picks another; '' is flat */
    profile: '',
    /* id -> {name, bands: [{type, freq, gain, q, on?}], preamp (dB), auto (lower the
       preamp further when the curve still boosts)} */
    profiles: {},
    /* output device id -> profile id ('' for the system default device) */
    devices: {},
    /* "album artist\u0001album" (lower case) -> profile id */
    albums: {},
    /* genre (lower case) -> profile id */
    genres: {},
    /* Bauer crossfeed strength 0 (off) .. 3 */
    crossfeed: 0,
    /* left and right swapped */
    swap: false,
    /* polarity inverted: 'none' | 'left' | 'right' | 'both' */
    invert: 'none',
    /* while comparing (A/B), the bypassed sound is brought to the EQ'd sound's loudness */
    levelMatch: true,
  },
  migrations: {},
};
