/* The offline help page (B24): which topics there are and how many paragraphs each has.
   The words live in locales/<lang>/help.json as topic.<id>.title and topic.<id>.p1 .. pN, so
   every language shows the same page; the test keeps the counts and the files in step. The
   shortcut list is not text: the renderer builds it from the live command registry. */

/** @type {readonly {id: string, paragraphs: number}[]} */
export const TOPICS = Object.freeze([
  { id: 'start', paragraphs: 3 },
  { id: 'library', paragraphs: 2 },
  { id: 'lyrics', paragraphs: 2 },
  { id: 'look', paragraphs: 3 },
  { id: 'sound', paragraphs: 3 },
  { id: 'views', paragraphs: 1 },
  { id: 'files', paragraphs: 3 },
  { id: 'trouble', paragraphs: 3 },
]);

/** Every key the page reads from help.json, in reading order. */
export function helpKeys() {
  return TOPICS.flatMap((t) => [`topic.${t.id}.title`, ...Array.from({ length: t.paragraphs }, (_, i) => `topic.${t.id}.p${i + 1}`)]);
}

/**
 * Shortcut rows for the page: commands with a key, not hidden, grouped by area, one row per
 * command with all its keys. Commands whose label is unknown keep their id.
 * @param {{id: string, labelKey: string, keys: string[], hidden?: boolean}[]} list
 * @param {(key: string) => string | null} label   null when the key has no text
 * @returns {{area: string, rows: {id: string, label: string, keys: string[]}[]}[]}
 */
export function shortcutGroups(list, label) {
  /** @type {Map<string, {id: string, label: string, keys: string[]}[]>} */
  const by = new Map();
  for (const c of list) {
    if (c.hidden || !c.keys.length) continue;
    const area = c.id.split('.')[0];
    if (!by.has(area)) by.set(area, []);
    /** @type {any} */ (by.get(area)).push({ id: c.id, label: label(c.labelKey) || c.id, keys: [...c.keys] });
  }
  return [...by].map(([area, rows]) => ({ area, rows })).sort((a, b) => (a.area < b.area ? -1 : 1));
}
