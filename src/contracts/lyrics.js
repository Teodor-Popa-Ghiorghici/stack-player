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
 * @property {number} [end]       end of the last word, seconds (enhanced LRC closing tag)
 */
/**
 * @typedef {object} LyricDoc
 * @property {'synced' | 'unsynced'} kind
 * @property {LyricLine[]} lines   sorted by t when synced
 * @property {number} [offset]    LRC [offset:] in ms / 1000. LRC convention: positive shows
 *   lyrics sooner, so a line is due when audio position + offset >= t (B06 picker).
 * @property {LyricMeta} meta
 */
/**
 * @typedef {object} LyricMeta
 * @property {string} [title]
 * @property {string} [artist]
 * @property {string} [album]
 * @property {string} [lang]
 * @property {string} [source]   where the lyrics came from (URL or note)
 * @property {number} [length]   song length the lyrics were made for, seconds ([length:])
 * @property {Record<string, string>} [other]  other LRC tags ([by:], [re:] ...), kept for round trips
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
