/* Undo and redo for layout edits (B19): a capped list of earlier documents and of undone
   ones. Pure: every call returns a new history. */

export const LIMIT = 100;

/**
 * @template T
 * @typedef {{past: T[], future: T[]}} History
 */

/** @template T @returns {History<T>} */
export const emptyHistory = () => ({ past: [], future: [] });

/** Remember `before` as the state an undo goes back to; a new edit forgets what was undone.
 * @template T @param {History<T>} h @param {T} before @returns {History<T>} */
export const record = (h, before) => ({ past: [...h.past, before].slice(-LIMIT), future: [] });

/** @template T @param {History<T>} h @param {T} now @returns {{h: History<T>, doc: T} | null} */
export function undo(h, now) {
  if (!h.past.length) return null;
  return { h: { past: h.past.slice(0, -1), future: [now, ...h.future] }, doc: h.past[h.past.length - 1] };
}

/** @template T @param {History<T>} h @param {T} now @returns {{h: History<T>, doc: T} | null} */
export function redo(h, now) {
  if (!h.future.length) return null;
  return { h: { past: [...h.past, now].slice(-LIMIT), future: h.future.slice(1) }, doc: h.future[0] };
}
