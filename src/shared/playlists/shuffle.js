/* Shuffle as an order, not a dice roll per track: the queue is reordered once, so nothing
   repeats until everything has played, the next track is known ahead (gapless preload),
   and "previous" goes back to what really played. Pure; rand is injectable for tests. */

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {'off' | 'tracks' | 'albums' | 'together' | 'rated'} ShuffleMode */

/** Modes in the order the toggle steps through them. */
export const MODES = /** @type {ShuffleMode[]} */ (['off', 'tracks', 'albums', 'together', 'rated']);

/** @template T @param {T[]} list @param {() => number} rand */
export function fisherYates(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** @param {Track} t */
const albumOf = (t) => t.albumId || `${t.albumArtist || t.artist}\u0000${t.album}`;
/** @param {Track} a @param {Track} b */
const byDisc = (a, b) => (a.discNo || 1) - (b.discNo || 1) || (a.trackNo || 0) - (b.trackNo || 0);

/** @param {Track[]} list @returns {Track[][]} albums in first-seen order */
function groups(list) {
  /** @type {Map<string, Track[]>} */
  const m = new Map();
  for (const t of list) {
    const k = albumOf(t);
    const g = m.get(k);
    if (g) g.push(t);
    else m.set(k, [t]);
  }
  return [...m.values()];
}

/** A weighted order without repeats (Efraimidis-Spirakis): a 5-star track tends to come
 * early, a 1-star one late, but every track plays once. Unrated counts as 2.5 stars.
 * @param {Track[]} list @param {() => number} rand */
function weighted(list, rand) {
  return list
    .map((t) => ({ t, k: Math.pow(Math.max(rand(), 1e-12), 1 / (0.5 + (t.rating ?? 2.5))) }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.t);
}

/**
 * @param {Track[]} list
 * @param {ShuffleMode} mode
 * @param {{rand?: () => number}} [o]
 * @returns {Track[]} a new array; 'off' returns the list as it was
 */
export function shuffleOrder(list, mode, o = {}) {
  const rand = o.rand || Math.random;
  switch (mode) {
    case 'tracks': return fisherYates(list, rand);
    case 'albums': return fisherYates(groups(list), rand).flatMap((g) => [...g].sort(byDisc));
    case 'together': return fisherYates(groups(list), rand).flatMap((g) => fisherYates(g, rand));
    case 'rated': return weighted(list, rand);
    default: return [...list];
  }
}

/**
 * The queue with what comes after the current track reordered; played tracks and the
 * current one stay where they are. In album modes the rest of the current album plays
 * on first, in order, so a shuffle never cuts an album in half.
 * @param {Track[]} queue @param {number} index the current track @param {ShuffleMode} mode
 * @param {{rand?: () => number}} [o]
 */
export function reshuffle(queue, index, mode, o = {}) {
  const head = queue.slice(0, index + 1);
  let rest = queue.slice(index + 1);
  const cur = queue[index];
  /** @type {Track[]} */
  let keep = [];
  if (cur && (mode === 'albums' || mode === 'together')) {
    const k = albumOf(cur);
    keep = rest.filter((t) => albumOf(t) === k).sort(byDisc);
    rest = rest.filter((t) => albumOf(t) !== k);
  }
  return [...head, ...keep, ...shuffleOrder(rest, mode, o)];
}

/** A seeded generator (mulberry32), for repeatable orders in tests and specs. @param {number} seed */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
