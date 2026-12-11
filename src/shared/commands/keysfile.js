/* keys.json in userData: the user's own key bindings and global hotkeys. Only what the
   user changed is stored, so a later default reaches everyone who kept it.
   { version: 1, keys: {id: [chord]}, global: {id: [chord]} } */
import { normalizeChord } from './chord.js';

export const KEYS_VERSION = 1;

/* Global hotkeys when they are switched on (off by default): the media keys only, so
   turning them on never takes a letter away from other apps. */
export const DEFAULT_GLOBAL = /** @type {Record<string, string[]>} */ ({
  'player.toggle': ['MediaPlayPause'],
  'player.next': ['MediaTrackNext'],
  'player.prev': ['MediaTrackPrevious'],
  'player.stop': ['MediaStop'],
});

/** @typedef {{version: number, keys: Record<string, string[]>, global: Record<string, string[]>}} KeysFile */

/** @returns {KeysFile} */
export const emptyKeysFile = () => ({ version: KEYS_VERSION, keys: {}, global: {} });

const ID = /^[a-z][a-z0-9]*(\.[a-z0-9-]+)+$/;

/** @param {unknown} m @returns {Record<string, string[]>} */
function cleanMap(m) {
  /** @type {Record<string, string[]>} */
  const out = {};
  if (!m || typeof m !== 'object' || Array.isArray(m)) return out;
  for (const [id, v] of Object.entries(m)) {
    if (!ID.test(id) || !Array.isArray(v)) continue;
    /** @type {string[]} */
    const chords = [];
    for (const c of v) {
      const n = normalizeChord(c);
      if (n && !chords.includes(n)) chords.push(n);
    }
    out[id] = chords;
  }
  return out;
}

/**
 * Whatever was on disk, as a valid KeysFile. Unknown versions newer than ours are read
 * as far as their shape allows; bad entries are dropped, never thrown on.
 * @param {unknown} raw
 * @returns {KeysFile}
 */
export function parseKeysFile(raw) {
  const f = emptyKeysFile();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return f;
  const r = /** @type {Record<string, unknown>} */ (raw);
  /* version 0 (none) was a bare {id: [chord]} map */
  if (r.version == null && !('keys' in r) && !('global' in r)) {
    f.keys = cleanMap(r);
    return f;
  }
  f.keys = cleanMap(r.keys);
  f.global = cleanMap(r.global);
  return f;
}

/** @param {KeysFile} f @param {'keys' | 'global'} which @param {string} id @param {string[]} chords @returns {KeysFile} */
export function bind(f, which, id, chords) {
  return { ...f, [which]: { ...f[which], [id]: [...chords] } };
}

/** Back to the default for one command (both tables). @param {KeysFile} f @param {string} id @returns {KeysFile} */
export function resetOne(f, id) {
  const keys = { ...f.keys };
  const global = { ...f.global };
  delete keys[id];
  delete global[id];
  return { ...f, keys, global };
}

/** @param {KeysFile} f @param {string} id */
export function globalOf(f, id) {
  return Object.prototype.hasOwnProperty.call(f.global, id)
    ? f.global[id]
    : DEFAULT_GLOBAL[id] || [];
}

/** Every global binding in force: [{chord, id}]. @param {KeysFile} f @param {(id: string) => boolean} known */
export function globalList(f, known) {
  const ids = new Set([...Object.keys(DEFAULT_GLOBAL), ...Object.keys(f.global)]);
  /** @type {{chord: string, id: string}[]} */
  const out = [];
  for (const id of [...ids].sort())
    if (known(id)) for (const chord of globalOf(f, id)) out.push({ chord, id });
  return out;
}
