/* The sleep timer and "stop after current" as pure decisions: given the clock, the
   track's position and what comes next, say whether to keep playing, fade (and how
   loud), or stop now. The renderer only applies the answer, so every case is tested
   here without audio. */

/**
 * @typedef {{kind: 'minutes', until: number} | {kind: 'album', album: string} | {kind: 'track', id: string}} Timer
 *   minutes: stop at a wall-clock time (ms); album: stop when the album playing when it
 *   was set ends; track: stop after the current track (no fade)
 * @typedef {{now: number, pos: number, dur: number, id: string | null, album: string | null,
 *   nextAlbum: string | null, playing: boolean}} Moment  nextAlbum: null when nothing follows
 * @typedef {{act: 'none'} | {act: 'fade', gain: number} | {act: 'stop'}} Decision
 */

/** The last fraction of a second where a track is treated as over: the engine moves on
 * at its end, so waiting for 0 would let the next track start. */
export const END_SLACK = 0.35;

/**
 * @param {Timer} t
 * @param {Moment} m
 * @param {number} fade seconds of fade-out before the stop (0: none)
 * @returns {Decision}
 */
export function decide(t, m, fade) {
  if (t.kind === 'minutes') {
    const left = (t.until - m.now) / 1000;
    if (left <= 0) return { act: 'stop' };
    if (fade > 0 && left < fade) return { act: 'fade', gain: left / fade };
    return { act: 'none' };
  }
  const left = m.dur > 0 ? m.dur - m.pos : Infinity;
  if (t.kind === 'track') {
    /* a crossfade or gapless step can already have moved on */
    if (m.id !== t.id) return { act: 'stop' };
    return left <= END_SLACK ? { act: 'stop' } : { act: 'none' };
  }
  if (m.album !== t.album) return { act: 'stop' };
  if (m.nextAlbum === t.album) return { act: 'none' };
  if (left <= END_SLACK) return { act: 'stop' };
  if (fade > 0 && left < fade) return { act: 'fade', gain: Math.max(0, (left - END_SLACK) / fade) };
  return { act: 'none' };
}

/**
 * The listening log's rule (ListenBrainz's): a play counts once the track has really been
 * heard for half its length or four minutes, whichever is less. Seeks do not count as
 * listening; a repeat of the same track counts again.
 * @typedef {{id: string | null, heard: number, last: number, logged: boolean}} Listen
 */
export const MAX_STEP = 2;
/** @returns {Listen} */
export const listenStart = () => ({ id: null, heard: 0, last: 0, logged: false });

/**
 * @param {Listen} s
 * @param {{id: string | null, pos: number, dur: number, playing: boolean}} m
 * @returns {{state: Listen, log: {id: string, ms: number} | null}}
 */
export function listenStep(s, m) {
  let st = s;
  if (m.id !== st.id || (st.logged && m.pos < st.last - 5 && m.pos < 2)) st = { id: m.id, heard: 0, last: m.pos, logged: false };
  const d = m.pos - st.last;
  const heard = m.playing && d > 0 && d <= MAX_STEP ? st.heard + d : st.heard;
  const need = Math.min(m.dur > 0 ? m.dur / 2 : 240, 240);
  const now = { ...st, heard, last: m.pos };
  if (!st.logged && st.id && heard >= need && need > 0) return { state: { ...now, logged: true }, log: { id: st.id, ms: Math.round(heard * 1000) } };
  return { state: now, log: null };
}

/** The engine moved to another track. If this one was left within a tick of its end it
 * played out (a short track can end between two ticks): the rest counts as heard.
 * @param {Listen} s @param {number} dur the track's length @returns {{state: Listen, log: {id: string, ms: number} | null}} */
export function listenEnd(s, dur) {
  if (!s.id || s.logged || !(dur > 0) || dur - s.last > MAX_STEP) return { state: s, log: null };
  return listenStep(s, { id: s.id, pos: Math.max(s.last, dur), dur, playing: true });
}

/**
 * Where a long track picks up again: only past the first 10 seconds and before the last
 * 30, so a finished audiobook chapter starts over and a barely started one starts clean.
 * @param {number | null | undefined} saved seconds @param {number} dur @returns {number | null}
 */
export function resumeAt(saved, dur) {
  if (saved == null || !(dur > 0)) return null;
  return saved > 10 && saved < dur - 30 ? saved : null;
}
