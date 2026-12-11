/* Pure: what the shell saves so a crash or forced kill loses at most 2 s, and how an
   open request becomes queue changes. No DOM, no engine: plain data in, plain data out. */

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../settings/schema/app.js').Session} Session */

/* fields worth keeping per queued track; cover art, gain etc. come back from the library */
const KEEP = [
  'id',
  'path',
  'title',
  'artist',
  'album',
  'duration',
  'codec',
  'sampleRate',
  'bitDepth',
  'channels',
  'coverId',
];

/** @param {Track} t @returns {Track} */
export function slimTrack(t) {
  /** @type {Record<string, unknown>} */
  const o = {};
  for (const k of KEEP)
    if (/** @type {any} */ (t)[k] !== undefined) o[k] = /** @type {any} */ (t)[k];
  return /** @type {Track} */ (o);
}

/**
 * @param {{tracks: Track[], index: number, position: number, volume: number, view: string}} s
 * @returns {Session}
 */
export function makeSession(s) {
  return {
    queue: s.tracks.map(slimTrack),
    index: s.tracks.length ? Math.max(0, Math.min(s.index, s.tracks.length - 1)) : -1,
    /* tenths: enough for restore, and an unchanged position does not rewrite the file */
    position: Math.max(0, Math.round(s.position * 10) / 10),
    volume: Math.max(0, Math.min(1, s.volume)),
    view: s.view,
  };
}

/** @param {Session} a @param {Session} b */
export function sameSession(a, b) {
  return (
    a.index === b.index &&
    a.position === b.position &&
    a.volume === b.volume &&
    a.view === b.view &&
    a.queue.length === b.queue.length &&
    a.queue.every((t, i) => t.id === b.queue[i].id)
  );
}

/** Validates what came back from settings (it may be from an older or newer build). @param {unknown} raw @returns {Session | null} */
export function readSession(raw) {
  /** @type {any} */
  const s = raw;
  if (!s || typeof s !== 'object' || !Array.isArray(s.queue)) return null;
  const queue = s.queue.filter(
    (/** @type {any} */ t) => t && typeof t.id === 'string' && typeof t.path === 'string',
  );
  if (!queue.length) return null;
  const num = (/** @type {unknown} */ n, /** @type {number} */ d) =>
    typeof n === 'number' && Number.isFinite(n) ? n : d;
  return makeSession({
    tracks: queue.map((/** @type {any} */ t) => ({
      ...t,
      title: String(t.title ?? ''),
      artist: String(t.artist ?? ''),
      album: String(t.album ?? ''),
      duration: num(t.duration, 0),
    })),
    index: num(s.index, 0),
    position: num(s.position, 0),
    volume: num(s.volume, 1),
    view: typeof s.view === 'string' ? s.view : '',
  });
}

/**
 * How an open request changes the queue.
 * play: replace the queue and start. enqueue: append; into an empty queue, load the
 * first new track paused.
 * @param {'play' | 'enqueue'} mode @param {number} newCount @param {number} queueLength
 * @returns {{op: 'none'} | {op: 'set', start: number, play: boolean} | {op: 'add'}}
 */
export function planOpen(mode, newCount, queueLength) {
  if (!newCount) return { op: 'none' };
  if (mode === 'play' || queueLength === 0) return { op: 'set', start: 0, play: mode === 'play' };
  return { op: 'add' };
}
