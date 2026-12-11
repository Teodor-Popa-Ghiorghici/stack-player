/* The personal label overlay (labels.json): a label key -> the user's own words. It
   wins over every language, so a renamed button keeps its name when the language changes.
   Pure: the file is read and written by the renderer's labels area through the bridge. */

export const MAX_LABEL = 80;
const KEY = /^[a-z][a-zA-Z0-9]*:[\w.-]+$/;

/** @typedef {Record<string, string>} Labels */

/**
 * Keeps only well-formed entries of a loaded file: a hand-edited or damaged labels.json
 * never breaks the words on screen.
 * @param {unknown} raw
 * @returns {Labels}
 */
export function cleanLabels(raw) {
  /** @type {Labels} */
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = /** @type {Record<string, unknown>} */ (raw).labels ?? raw;
  if (!src || typeof src !== 'object') return out;
  for (const [k, v] of Object.entries(src)) {
    if (!KEY.test(k) || typeof v !== 'string') continue;
    const s = tidy(v);
    if (s) out[k] = s;
  }
  return out;
}

/** @param {string} s */
const tidy = (s) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_LABEL);

/**
 * A new overlay with one label renamed. An empty name, or the label's own words in the
 * current language, removes the entry instead (that is a reset).
 * @param {Labels} labels
 * @param {string} key
 * @param {string} name
 * @param {string} [original]
 * @returns {Labels}
 */
export function renameLabel(labels, key, name, original) {
  if (!KEY.test(key)) throw new Error(`not a label key: ${key}`);
  const s = tidy(String(name ?? ''));
  if (!s || s === original) return resetLabel(labels, key);
  return { ...labels, [key]: s };
}

/** @param {Labels} labels @param {string} key @returns {Labels} */
export function resetLabel(labels, key) {
  if (!Object.hasOwn(labels, key)) return labels;
  const { [key]: _gone, ...rest } = labels;
  return rest;
}

/** The file's shape on disk: versioned, so a later format can migrate it. */
/** @param {Labels} labels */
export const toFile = (labels) => ({ version: 1, labels });

/** @param {string} key */
export const isLabelKey = (key) => KEY.test(key);
