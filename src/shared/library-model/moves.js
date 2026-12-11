/* Scan planning: which files are new, changed, unchanged or gone, and which "gone + new"
   pairs are really one file that moved (same fingerprint), so its plays and ratings stay. */
import { toSlash } from './paths.js';

/** @typedef {{path: string, size: number, mtime: number}} FileStat */
/** @typedef {{id: number, path: string, size: number, mtime: number, fingerprint: string}} Known */

/**
 * @param {Known[]} known   rows under the scanned roots
 * @param {FileStat[]} seen files found on disk now
 */
export function planScan(known, seen) {
  const byPath = new Map(known.map((k) => [toSlash(k.path), k]));
  /** @type {FileStat[]} */
  const toRead = [];
  /** @type {Known[]} */
  const unchanged = [];
  const present = new Set();
  for (const f of seen) {
    const p = toSlash(f.path);
    present.add(p);
    const k = byPath.get(p);
    /* mtime in whole milliseconds: file systems round differently */
    if (k && k.size === f.size && Math.floor(k.mtime) === Math.floor(f.mtime)) unchanged.push(k);
    else toRead.push(f);
  }
  const missing = known.filter((k) => !present.has(toSlash(k.path)));
  return { toRead, unchanged, missing };
}

/**
 * Pairs missing rows with newly read files by fingerprint. Each missing row moves at most
 * once; ambiguous fingerprints (two missing rows alike) pair in path order.
 * @template {{path: string, fingerprint: string}} R
 * @param {Known[]} missing @param {R[]} added
 * @returns {{moves: {id: number, from: string, to: R}[], added: R[], removed: Known[]}}
 */
export function matchMoves(missing, added) {
  /** @type {Map<string, Known[]>} */
  const pool = new Map();
  for (const m of [...missing].sort((a, b) => a.path.localeCompare(b.path))) {
    const l = pool.get(m.fingerprint) || [];
    l.push(m);
    pool.set(m.fingerprint, l);
  }
  /** @type {{id: number, from: string, to: R}[]} */
  const moves = [];
  /** @type {R[]} */
  const rest = [];
  for (const a of [...added].sort((x, y) => x.path.localeCompare(y.path))) {
    const m = pool.get(a.fingerprint)?.shift();
    if (m) moves.push({ id: m.id, from: m.path, to: a });
    else rest.push(a);
  }
  const moved = new Set(moves.map((m) => m.id));
  return { moves, added: rest, removed: missing.filter((m) => !moved.has(m.id)) };
}
