/* Pure helpers for the OS media session (navigator.mediaSession): what to show and
   which command a media key or OS button runs. */

/** @typedef {import('../../contracts/library.js').Track} Track */

/* transport actions; the player area (B02/B09) owns player.*, the shell's own
   commands stand in until it exists */
export const ACTIONS = ['play', 'pause', 'toggle', 'next', 'prev', 'stop', 'seek'];

/**
 * @param {string} action  one of ACTIONS
 * @param {(id: string) => boolean} has
 * @returns {string | null}
 */
export function commandFor(action, has) {
  if (!ACTIONS.includes(action)) return null;
  for (const id of [`player.${action}`, `shell.${action}`]) if (has(id)) return id;
  return null;
}

/** @param {Track} t @param {string | null} [art] @returns {{title: string, artist: string, album: string, artwork: {src: string, sizes?: string}[]}} */
export function metadataFor(t, art) {
  const name = t.path.split(/[\\/]/).pop() || '';
  return {
    title: t.title || name.replace(/\.[^.]+$/, ''),
    artist: t.artist || t.albumArtist || '',
    album: t.album || '',
    artwork: art ? [{ src: art, sizes: '512x512' }] : [],
  };
}

/** Chromium throws on position > duration or a non-finite duration. @param {number} duration @param {number} position */
export function positionState(duration, position) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  return {
    duration,
    position: Math.max(0, Math.min(Number.isFinite(position) ? position : 0, duration)),
    playbackRate: 1,
  };
}
