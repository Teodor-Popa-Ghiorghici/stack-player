/* Where files go when the library moves them: "move to folder" and "autosort into genre
   folders". Pure: the main process does the renames and keeps the way back for undo. */
import { toSlash, isUnder, folderOf, nameOf } from '../library-model/paths.js';

/** @typedef {{id: string, path: string, genre?: string}} Movable */
/** @typedef {{id: string, from: string, to: string}} Move */

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** A folder name every file system takes. @param {string} s */
export function safeName(s) {
  const n = String(s ?? '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 100);
  if (!n) return '';
  return RESERVED.test(n) ? `_${n}` : n;
}

/** The deepest root holding p. @param {string} p @param {string[]} roots */
export function rootOf(p, roots) {
  return roots.map(toSlash).filter((r) => isUnder(p, r)).sort((a, b) => b.length - a.length)[0] || null;
}

/** @param {string} a @param {string} b */
const join = (a, b) => (a.endsWith('/') ? a + b : `${a}/${b}`);

/**
 * Moves into one folder, keeping file names. Files already there are left out.
 * @param {Movable[]} tracks @param {string} folder @returns {Move[]}
 */
export function planMoveTo(tracks, folder) {
  const dir = toSlash(folder);
  return tracks
    .filter((t) => folderOf(toSlash(t.path)) !== dir)
    .map((t) => ({ id: t.id, from: t.path, to: join(dir, nameOf(t.path)) }));
}

/**
 * Autosort: each file's folder, relative to its library root, goes under a folder named
 * after its genre (Root/Artist/Album/x.flac -> Root/Rock/Artist/Album/x.flac). A first
 * folder that is already a genre folder is replaced, so sorting twice does not nest.
 * @param {Movable[]} tracks @param {string[]} roots @param {string} unknown  folder for no genre
 * @param {string[]} [known]  every genre in the library, so a file sorted under an old genre moves out of it
 * @returns {Move[]}
 */
export function planAutosort(tracks, roots, unknown, known = []) {
  const genres = new Set([...known, ...tracks.map((t) => t.genre || unknown)].map((g) => safeName(g).toLowerCase()));
  genres.add(safeName(unknown).toLowerCase());
  /** @type {Move[]} */
  const out = [];
  for (const t of tracks) {
    const p = toSlash(t.path);
    const root = rootOf(p, roots);
    const g = safeName(t.genre || unknown);
    if (!root || !g) continue;
    const rel = folderOf(p).slice(root.length).split('/').filter(Boolean);
    if (rel.length && genres.has(rel[0].toLowerCase())) rel.shift();
    const to = [root.replace(/\/$/, ''), g, ...rel, nameOf(p)].join('/');
    if (to !== p) out.push({ id: t.id, from: t.path, to });
  }
  return out;
}

/** The way back. @param {Move[]} moves @returns {Move[]} */
export const reverse = (moves) => moves.map((m) => ({ id: m.id, from: m.to, to: m.from })).reverse();
