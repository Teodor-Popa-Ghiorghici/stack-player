/* Undo instead of "are you sure?": every destructive library action pushes the way back.
   The newest entry is the one an Undo button or Ctrl+Z takes back. */

/** @typedef {{key: string, params?: Record<string, string | number>, undo: () => Promise<unknown> | unknown}} UndoEntry */

/** @param {number} [limit] */
export function createUndo(limit = 20) {
  /** @type {UndoEntry[]} */
  const stack = [];
  return {
    /** @param {UndoEntry} e */
    push(e) {
      stack.push(e);
      if (stack.length > limit) stack.shift();
    },
    peek: () => stack[stack.length - 1] || null,
    size: () => stack.length,
    /** Takes back the newest action. @returns {Promise<UndoEntry | null>} */
    async undo() {
      const e = stack.pop();
      if (!e) return null;
      await e.undo();
      return e;
    },
  };
}
