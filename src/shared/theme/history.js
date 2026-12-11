/* Undo and redo for the theme editor: a list of whole theme states (themes are small).
   A burst of edits to the same field (dragging a colour picker) folds into one step. */

/**
 * @template T
 * @param {T} first
 * @param {{max?: number}} [o]
 */
export function createHistory(first, o = {}) {
  const max = o.max ?? 100;
  /** @type {T[]} */
  let past = [];
  /** @type {T[]} */
  let future = [];
  let now = first;
  /** @type {string | null} */
  let lastKey = null;
  return {
    get: () => now,
    /** @param {T} next @param {string} [key] same key as the last push replaces it instead of adding a step */
    push(next, key) {
      if (key && key === lastKey && past.length) now = next;
      else { past.push(now); if (past.length > max) past = past.slice(-max); now = next; }
      lastKey = key || null;
      future = [];
    },
    undo() { if (!past.length) return false; future.push(now); now = /** @type {T} */ (past.pop()); lastKey = null; return true; },
    redo() { if (!future.length) return false; past.push(now); now = /** @type {T} */ (future.pop()); lastKey = null; return true; },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    /** @param {T} v */
    reset(v) { past = []; future = []; now = v; lastKey = null; },
  };
}
