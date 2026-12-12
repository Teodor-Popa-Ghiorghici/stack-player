/* The disc under the art (B21): which one, how it turns, where the tonearm sits, how
   full each cassette reel is. Pure geometry; src/renderer/nowplaying/disc.js draws it. */

export const DISCS = /** @type {const} */ (['cd', 'vinyl', 'cassette', 'none']);
/** @typedef {typeof DISCS[number]} Disc */

/**
 * The listener's choice wins; 'theme' (the default) means the theme's, and a theme that
 * names none gets today's CD.
 * @param {string} setting @param {string | undefined} themeDisc @returns {Disc}
 */
export function discOf(setting, themeDisc) {
  const ok = (/** @type {any} */ d) => DISCS.includes(d);
  if (ok(setting)) return /** @type {Disc} */ (setting);
  return ok(themeDisc) ? /** @type {Disc} */ (themeDisc) : 'cd';
}

/** The disc after `d` (wraps). @param {string} d */
export const nextDisc = (d) => DISCS[(Math.max(0, DISCS.indexOf(/** @type {any} */ (d))) + 1) % DISCS.length];

/* revolutions per minute: a CD at the start of a disc is ~500, which reads as a blur, so
   it turns in the rack's 24 steps at a speed the eye can follow; vinyl is 33 1/3 */
const RPM = { cd: 40, vinyl: 100 / 3, cassette: 12, none: 0 };

/**
 * The disc's angle (radians, 0..2pi) at `clock` seconds. A CD steps in 24 positions, the
 * way the rack's always did; the others turn smoothly.
 * @param {Disc} disc @param {number} clock
 */
export function spinAngle(disc, clock) {
  const turns = ((RPM[disc] || 0) / 60) * Math.max(0, clock || 0);
  let a = (turns % 1) * Math.PI * 2;
  if (disc === 'cd') a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
  return a % (Math.PI * 2);
}

/* the tonearm in degrees from its rest: lead-in groove, then inward to the run-out */
export const ARM = { rest: 0, start: 20, end: 42 };

/**
 * Where the tonearm is: at rest with no music, over the lead-in at 0, at the run-out at 1.
 * @param {number} progress 0..1 @param {boolean} engaged  a track is loaded and not stopped
 */
export function tonearm(progress, engaged) {
  if (!engaged) return ARM.rest;
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return ARM.start + (ARM.end - ARM.start) * p;
}

/**
 * The cassette's two reels: tape moves from the left (supply) to the right (take-up) and
 * keeps its length, so the areas of the two tape packs add up to the same total.
 * @param {number} progress 0..1 @param {number} hub  bare hub radius @param {number} full  a full reel's radius
 */
export function reels(progress, hub, full) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const area = full * full - hub * hub;
  return { left: Math.sqrt(full * full - p * area), right: Math.sqrt(hub * hub + p * area) };
}
