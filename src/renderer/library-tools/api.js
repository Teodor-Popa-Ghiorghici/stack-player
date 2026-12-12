/* B26: the library-tools calls of the library service (src/main/library/tools/). The
   fixture library has none: then `api()` is null and the tools say so. */

/**
 * @typedef {object} ToolsApi
 * @property {() => Promise<{key: string, best: string, tracks: import('../../contracts/library.js').Track[]}[]>} dupes
 * @property {() => Promise<import('../../contracts/library.js').Album[]>} noCovers
 * @property {(album: string) => Promise<{path: string, name: string}[]>} coverChoices
 * @property {(album: string, path: string) => Promise<string>} setCover
 * @property {(album: string) => Promise<string>} notes
 * @property {(album: string, text: string) => Promise<string>} setNotes
 * @property {(years?: number) => Promise<import('../../contracts/library.js').Album[]>} onThisDay
 */
const NAMES = /** @type {Record<keyof ToolsApi, string>} */ ({
  dupes: 'toolDupes', noCovers: 'toolNoCovers', coverChoices: 'toolCoverChoices', setCover: 'toolSetCover',
  notes: 'toolNotes', setNotes: 'toolSetNotes', onThisDay: 'toolOnThisDay',
});

/** @param {{source: () => string, bridge?: {call: (m: string, ...a: any[]) => Promise<any>}}} o @returns {() => ToolsApi | null} */
export function createToolsApi(o) {
  /** @type {ToolsApi | null} */
  let api = null;
  return () => {
    if (o.source() !== 'db' || !o.bridge) return null;
    const b = o.bridge;
    api ??= /** @type {any} */ (Object.fromEntries(Object.entries(NAMES).map(([k, m]) => [k, (/** @type {any[]} */ ...a) => b.call(m, ...a)])));
    return api;
  };
}
