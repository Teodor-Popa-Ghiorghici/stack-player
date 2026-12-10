/* Lyrics types. Parsing, timing and sources: B06 (pure core), B13 (panel), B15 (AI/LRC/tap). */

/**
 * @typedef {object} LyricWord
 * @property {number} t      start, seconds
 * @property {string} text
 */
/**
 * @typedef {object} LyricLine
 * @property {number} t           start, seconds; -1 for unsynced lines
 * @property {string} text
 * @property {LyricWord[]} [words]  enhanced LRC word timing
 * @property {string} [tr]        translation
 * @property {string} [voice]     singer, for duets ('v1', 'v2' ...)
 */
/**
 * @typedef {object} LyricDoc
 * @property {'synced' | 'unsynced'} kind
 * @property {LyricLine[]} lines   sorted by t when synced
 * @property {number} [offset]    seconds added to every t (LRC [offset:] in ms / 1000)
 * @property {{title?: string, artist?: string, album?: string, lang?: string, source?: string}} meta
 */

/** @returns {LyricDoc} */
export const emptyDoc = () => ({ kind: 'unsynced', lines: [], meta: {} });

/**
 * Structural check used at the boundary (files, pasted AI replies): returns a list of
 * problems, empty when the doc is usable.
 * @param {unknown} doc
 * @returns {string[]}
 */
export function checkDoc(doc) {
  /** @type {string[]} */
  const errs = [];
  const d = /** @type {any} */ (doc);
  if (!d || typeof d !== 'object') return ['not an object'];
  if (d.kind !== 'synced' && d.kind !== 'unsynced') errs.push('kind must be synced or unsynced');
  if (!Array.isArray(d.lines)) return [...errs, 'lines must be an array'];
  let last = -Infinity;
  d.lines.forEach((/** @type {any} */ l, /** @type {number} */ i) => {
    if (typeof l?.text !== 'string') errs.push(`line ${i}: text missing`);
    if (typeof l?.t !== 'number' || Number.isNaN(l.t)) errs.push(`line ${i}: t must be a number`);
    else if (d.kind === 'synced') {
      if (l.t < last) errs.push(`line ${i}: out of order`);
      last = l.t;
    }
  });
  return errs;
}
