/* What is said aloud, politely (B22): a track change, once. Never a lyric line, never a
   position tick: those would talk over the music and the screen reader's own reading. */

/**
 * The words for a track change as an i18n key and its arguments, or null for nothing.
 * @param {{id?: string, title?: string, artist?: string} | null | undefined} track
 * @returns {{key: string, p: Record<string, string>} | null}
 */
export function trackLine(track) {
  if (!track || !track.title) return null;
  return { key: 'a11y:announce.track', p: { title: track.title, artist: track.artist || '', hasArtist: track.artist ? 'yes' : 'no' } };
}

/**
 * Lets one announcement per track through: a reload of the same track, or the queue
 * telling us twice, stays quiet.
 * @param {number} [ms]  the same id again within this many ms is dropped
 */
export function createGate(ms = 2000) {
  let last = '', at = -Infinity;
  /** @param {string} id @param {number} now */
  return (id, now) => {
    if (id === last && now - at < ms) return false;
    last = id;
    at = now;
    return true;
  };
}
