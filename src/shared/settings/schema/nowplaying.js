/* Now playing, visuals and the mini player (B21). The disc's look follows the theme
   unless the listener picks one; everything here is the listener's own choice. */

/** @type {import('../migrate.js').AreaSchema} */
export default {
  area: 'nowplaying',
  version: 1,
  defaults: {
    /* 'theme' | 'cd' | 'vinyl' | 'cassette' | 'none' */
    disc: 'theme',
    /* where the lyrics sit in Now Playing and Theater: 'auto' (beside on a wide screen,
       under on a tall one) | 'beside' | 'under' | 'off' */
    lyrics: 'auto',
    /* src/shared/visuals/styles.js STYLES */
    visual: 'mirrored',
    /* the listener froze the visual (pausable without pausing the music) */
    visualPaused: false,
    /* Theater asks the window for the whole screen */
    theaterFullscreen: true,
    /* the mini player: 's' | 'm' | 'l', always on top, the lyric strip */
    miniSize: 'm',
    miniOnTop: true,
    miniLyrics: true,
  },
  migrations: {},
};
