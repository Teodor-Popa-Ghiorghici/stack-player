/* B16: the playlist calls of the library service (src/main/library/playlists/), over the
   library bridge. The fixture library (library.source 'fake') has none: then `api()` is
   null and the playlist areas stay out of the way. */

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../shared/playlists/tree.js').PlaylistRow} PlaylistRow */
/** @typedef {import('../../shared/smart-rules/translate.js').SmartRules} SmartRules */
/** @template T @typedef {{items: T[], total: number, offset: number}} Page */

/**
 * @typedef {object} PlaylistApi
 * @property {() => Promise<PlaylistRow[]>} list
 * @property {(spec: {kind: 'list' | 'smart' | 'folder', name: string, parent?: string | null, rules?: SmartRules, tracks?: string[]}) => Promise<string>} create
 * @property {(id: string, name: string) => Promise<string>} rename
 * @property {(id: string, parent: string | null, before?: string | null) => Promise<{parent: string | null, pos: number}>} move
 * @property {(id: string, at: {parent: string | null, pos: number}) => Promise<void>} place
 * @property {(id: string) => Promise<any>} remove
 * @property {(snapshot: any) => Promise<void>} restore
 * @property {(id: string, tracks: string[], at?: number) => Promise<string[]>} add
 * @property {(id: string, indexes: number[]) => Promise<string[]>} removeAt
 * @property {(id: string, indexes: number[], to: number) => Promise<string[]>} reorder
 * @property {(id: string, tracks: string[]) => Promise<void>} setItems
 * @property {(id: string, q?: {offset?: number, limit?: number}) => Promise<Page<Track>>} tracks
 * @property {(id: string) => Promise<SmartRules | null>} rules
 * @property {(id: string, rules: SmartRules) => Promise<SmartRules>} setRules
 * @property {(id: string) => Promise<void>} reseed
 * @property {(rules: SmartRules) => Promise<number>} preview
 * @property {(file: string, parent?: string | null) => Promise<{id: string, name: string, matched: number, missing: number, missingPaths: string[]}>} importFile
 * @property {(id: string, file: string) => Promise<{file: string, count: number}>} exportFile
 * @property {(id: string, ms: number) => Promise<number>} logPlay
 * @property {(play: number, ms: number) => Promise<void>} logPlayMs
 * @property {(q?: {offset?: number, limit?: number}) => Promise<Page<Track>>} history
 * @property {(year: number) => Promise<any>} review
 * @property {(file: string, year?: number) => Promise<{file: string, count: number}>} exportListens
 * @property {(ids: string[], stars: number) => Promise<[string, number | null][]>} setRating
 * @property {(id: string) => Promise<number | null>} resumeGet
 * @property {(id: string, pos: number | null) => Promise<void>} resumeSet
 */

const NAMES = /** @type {Record<keyof PlaylistApi, string>} */ ({
  list: 'plList', create: 'plCreate', rename: 'plRename', move: 'plMove', place: 'plPlace', remove: 'plDelete', restore: 'plRestore',
  add: 'plAdd', removeAt: 'plRemoveAt', reorder: 'plReorder', setItems: 'plSetItems', tracks: 'plTracks', rules: 'plRules',
  setRules: 'plSetRules', reseed: 'plReseed', preview: 'plPreview', importFile: 'plImport', exportFile: 'plExport',
  logPlay: 'logPlay', logPlayMs: 'logPlayMs', history: 'history', review: 'review', exportListens: 'exportListens',
  setRating: 'setRating', resumeGet: 'resumeGet', resumeSet: 'resumeSet',
});

/**
 * @param {{source: () => string, bridge?: import('../../shared/library-model/client.js').LibraryBridge}} o
 * @returns {() => PlaylistApi | null}
 */
export function createApi(o) {
  /** @type {PlaylistApi | null} */
  let api = null;
  return () => {
    if (o.source() !== 'db' || !o.bridge) return null;
    if (!api) {
      const b = o.bridge;
      api = /** @type {any} */ (Object.fromEntries(Object.entries(NAMES).map(([k, m]) => [k, (/** @type {any[]} */ ...a) => b.call(m, ...a)])));
    }
    return api;
  };
}
