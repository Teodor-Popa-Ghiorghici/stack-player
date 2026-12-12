/* Which visual, and when it may draw. The three the rack always had come first, in the
   rack's order, so the face's V and the panel agree on what "mirrored" means. */

export const STYLES = /** @type {const} */ (['mirrored', 'bargraph', 'scope', 'spectrogram', 'circular', 'particles', 'art-bars']);
/** @typedef {typeof STYLES[number]} Style */

/** @param {string} s @returns {Style} */
export const styleOf = (s) => (STYLES.includes(/** @type {any} */ (s)) ? /** @type {Style} */ (s) : 'mirrored');

/** The style after `s` (wraps). @param {string} s @param {number} [d] */
export function nextStyle(s, d = 1) {
  const i = STYLES.indexOf(styleOf(s));
  return STYLES[(i + d + STYLES.length * 4) % STYLES.length];
}

/**
 * Frames run only when someone can see them and something moves: on screen, the
 * window shown, music playing, not paused by the listener. Anything else costs nothing.
 * @param {{onScreen: boolean, pageVisible: boolean, playing: boolean, paused: boolean}} s
 */
export const shouldAnimate = (s) => s.onScreen && s.pageVisible && s.playing && !s.paused;

/** Reduced motion still shows the music, but as a few still pictures a second. */
export const REDUCED_FPS = 4;

/**
 * Is a frame due at `now` (ms)? Full motion: every display frame. Reduced: REDUCED_FPS.
 * @param {number} now @param {number} last @param {boolean} reduced
 */
export const frameDue = (now, last, reduced) => !reduced || now - last >= 1000 / REDUCED_FPS - 2;

/**
 * Rolling frame stats for the perf check: frames, and the mean fps over the window.
 * @param {number} [window] ms
 */
export function createFpsMeter(window = 2000) {
  /** @type {number[]} */
  const t = [];
  let frames = 0;
  return {
    /** @param {number} now ms */
    tick(now) {
      frames++;
      t.push(now);
      while (t.length && now - t[0] > window) t.shift();
    },
    frames: () => frames,
    /** frames per second over the window (0 with fewer than two frames) */
    fps() {
      if (t.length < 2) return 0;
      return ((t.length - 1) * 1000) / (t[t.length - 1] - t[0]);
    },
    reset() { t.length = 0; },
  };
}
