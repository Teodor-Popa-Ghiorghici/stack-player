/* The mini player (B21): its sizes, the state the main window sends it, and its clock.
   The mini window plays nothing; it shows what the main window says and asks it to act. */
import { pickLine } from '../lyrics/index.js';

/* S is one line (title, buttons); M adds the artist and a position bar; L adds the art
   and the lyric strip's next line. Sizes are CSS pixels. */
export const MINI_SIZES = /** @type {const} */ ({ s: { w: 360, h: 64 }, m: { w: 440, h: 132 }, l: { w: 520, h: 232 } });
/** @typedef {keyof typeof MINI_SIZES} MiniSize */

/** @param {string} s @returns {MiniSize} */
export const sizeOf = (s) => (s === 's' || s === 'm' || s === 'l' ? s : 'm');

/**
 * @typedef {object} MiniState
 * @property {string} title @property {string} artist @property {string} album
 * @property {number} pos  seconds at `at` @property {number} at  ms since 1970 when pos was read (both windows share Date.now)
 * @property {number} dur @property {boolean} playing @property {number} rate  playback speed
 * @property {string} line  the lit lyric line ('' when none) @property {string} next  the line after it
 * @property {string} lang @property {Record<string, string>} look  CSS custom properties to wear
 * @property {string} art  a data: or blob: URL ('' when none)
 */

/**
 * The state to send, from what the main window knows. Strings are cut to what fits on
 * screen, so a hostile tag cannot make the message large.
 * @param {{track: any, pos: number, at: number, playing: boolean, rate?: number, lyrics?: {doc: any, offset: number} | null,
 *   lang: string, look?: Record<string, string>, art?: string}} o
 * @returns {MiniState}
 */
export function miniState(o) {
  const s = (/** @type {any} */ v, n = 300) => String(v ?? '').slice(0, n);
  const t = o.track || {};
  let line = '', next = '';
  const doc = o.lyrics?.doc;
  if (doc?.kind === 'synced') {
    const p = pickLine(doc, o.pos, o.lyrics?.offset || 0, { length: t.duration });
    line = p.active ? p.line?.text || '' : '';
    next = p.next?.[0]?.text || '';
  }
  return {
    title: s(t.title || t.name), artist: s(t.artist), album: s(t.album),
    pos: Math.max(0, Number(o.pos) || 0), at: Number(o.at) || 0, dur: Math.max(0, Number(t.duration) || 0),
    playing: !!o.playing, rate: Number(o.rate) > 0 ? Number(o.rate) : 1,
    line: s(line), next: s(next), lang: s(o.lang, 20), look: o.look || {}, art: s(o.art, 2_000_000),
  };
}

/**
 * Where the song is now, from the last state: it moves on by itself while playing, so the
 * main window need only send changes (and a few corrections a second).
 * @param {Pick<MiniState, 'pos' | 'at' | 'dur' | 'playing' | 'rate'>} s @param {number} now ms on the same clock as `at`
 */
export function clockAt(s, now) {
  const p = s.playing ? s.pos + (Math.max(0, now - s.at) / 1000) * (s.rate || 1) : s.pos;
  return s.dur > 0 ? Math.min(p, s.dur) : p;
}
