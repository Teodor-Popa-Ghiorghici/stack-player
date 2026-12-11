/* The Library contract (src/contracts/library.js) for the renderer, over the preload's
   window.stack.library. Pure: it only needs the bridge object, so tests pass a fake. */
import { createBus } from '../../contracts/events.js';
import { createFakeLibrary } from '../../contracts/library.js';

/** @typedef {import('../../contracts/library.js').Library} Library */
/**
 * @typedef {object} LibraryBridge
 * @property {(method: string, ...args: any[]) => Promise<any>} call
 * @property {(id: string, size: number) => Promise<Uint8Array | null>} cover
 * @property {(fn: (event: string, data: any) => void) => () => void} on
 */
/**
 * @typedef {Library & {
 *   roots: () => Promise<string[]>, addRoot: (path: string) => Promise<string[]>,
 *   removeRoot: (path: string) => Promise<string[]>, scan: (roots?: string[]) => Promise<any>,
 *   stopScan: () => Promise<void>, watch: (on: boolean) => Promise<void>,
 *   rate: (id: string, stars: number) => Promise<void>, played: (id: string, ms: number) => Promise<void>,
 *   stats: (id: string) => Promise<{plays: number, lastPlayed: number | null, rating: number | null}>,
 *   dispose: () => void,
 *   edit: (ids: string[], fields: Record<string, unknown>) => Promise<any[]>, unedit: (undo: any[]) => Promise<void>,
 *   label: (ids: string[], name: string, on: boolean) => Promise<string[]>, labelsOf: (id: string) => Promise<string[]>,
 *   info: (id: string) => Promise<Record<string, any> | null>,
 *   moveFiles: (moves: {id: string, from: string, to: string}[]) => Promise<{done: {id: string, from: string, to: string}[], failed: {id: string, error: string}[]}>}} DbLibrary
 */

/** @param {LibraryBridge} b @returns {DbLibrary} */
export function createIpcLibrary(b) {
  const events = /** @type {Library['events']} */ (createBus());
  const off = b.on((event, data) => events.emit(/** @type {any} */ (event), data));
  /** @type {Map<string, Promise<string | null>>} */
  const urls = new Map();
  /** @param {string} m */
  const fwd = (m) => (/** @type {any[]} */ ...a) => b.call(m, ...a);
  return {
    events,
    tracks: fwd('tracks'),
    albums: fwd('albums'),
    artists: fwd('artists'),
    folders: fwd('folders'),
    track: fwd('track'),
    search: fwd('search'),
    roots: fwd('roots'),
    addRoot: fwd('addRoot'),
    removeRoot: fwd('removeRoot'),
    scan: fwd('scan'),
    stopScan: fwd('stopScan'),
    watch: fwd('watch'),
    rate: fwd('rate'),
    played: fwd('played'),
    stats: fwd('stats'),
    /* B10: edits, labels, facets, file moves */
    edit: fwd('edit'),
    unedit: fwd('unedit'),
    label: fwd('label'),
    facets: fwd('facets'),
    labelsOf: fwd('labelsOf'),
    info: fwd('info'),
    moveFiles: fwd('moveFiles'),
    /* blob URLs are made once per cover and size and kept for the session */
    cover(id, size) {
      const key = `${id}@${size <= 128 ? 128 : 512}`;
      let u = urls.get(key);
      if (!u) {
        u = b.cover(id, size).then((bytes) => (bytes ? URL.createObjectURL(new Blob([/** @type {any} */ (bytes)], { type: 'image/jpeg' })) : null));
        urls.set(key, u);
      }
      return u;
    },
    dispose() {
      off();
      for (const u of urls.values()) u.then((x) => x && URL.revokeObjectURL(x));
      urls.clear();
    },
  };
}

/**
 * Picks the library for the renderer: the database when `library.source` is 'db' and the
 * bridge has one, else the fake (fixture data) so UI work runs without a library.
 * @param {{source: string, bridge?: LibraryBridge, fakeData?: () => Promise<{tracks: any[]}>}} o
 * @returns {Promise<Library>}
 */
export async function selectLibrary(o) {
  if (o.source === 'db' && o.bridge) return createIpcLibrary(o.bridge);
  return createFakeLibrary((await o.fakeData?.()) || { tracks: [] });
}
