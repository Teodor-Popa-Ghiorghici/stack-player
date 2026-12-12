/* Quick skip lengths (B26, as Plexamp offers): the short and long jumps step through a
   fixed list, so a key can cycle them and the face can say the new length. */

export const SKIPS = [5, 10, 15, 30, 60];

/** The next length after `now` (wrapping), for a "cycle" command. @param {number} now */
export function nextSkip(now) {
  const i = SKIPS.indexOf(now);
  return SKIPS[(i + 1) % SKIPS.length];
}

/** Where a jump lands: inside the track, never past its end (a jump there is the next track's job). @param {number} pos @param {number} by @param {number} duration */
export function jumpTo(pos, by, duration) {
  const to = Math.max(0, pos + by);
  return duration > 0 ? Math.min(to, Math.max(0, duration - 0.5)) : to;
}

/** Seconds as the face says them: 45 s, 1 min. @param {number} s */
export const skipWords = (s) => (s >= 60 && s % 60 === 0 ? { n: s / 60, unit: 'min' } : { n: s, unit: 's' });
