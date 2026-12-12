/* What the lyrics tools need from the rest of the app, in one place: the bridge to main,
   the songs a run is about, and the shared state every view draws from. */

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../shared/lyrics-tools/review.js').ReviewRow} ReviewRow */
/**
 * @typedef {object} LyricsToolsBridge
 * @property {(r: {audio: string, where: 'music' | 'store', lrc: string, artist?: string, title?: string}) => Promise<{file: string, where: 'music' | 'store', moved: boolean}>} save
 * @property {(q: {folder?: string, files?: string[]}) => Promise<{files: import('../../shared/lyrics/match.js').LrcCandidate[], capped: boolean}>} scan
 * @property {(file: string) => Promise<string>} read
 * @property {(tracks: {path: string, artist?: string, title?: string, duration?: number}[]) => Promise<boolean[]>} synced
 * @property {(text: string) => Promise<void>} copy
 * @property {() => Promise<string>} paste
 */
/**
 * @typedef {object} ToolsCtx
 * @property {import('../../contracts/commands.js').Commands} commands
 * @property {import('../../contracts/settings.js').Settings} settings
 * @property {(k: string, p?: any) => string} t
 * @property {any} engine
 * @property {LyricsToolsBridge | undefined} bridge
 * @property {(lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void} log
 * @property {() => import('../../contracts/library.js').Library} library
 * @property {() => any} ui   the library screen (B10), null before it exists
 * @property {() => Promise<string | null>} pickFolder  the system folder picker
 * @property {() => any} [lyricsNow]  B13: the playing track's lyrics ({track, state, doc})
 */

/** A song the tools can work on: it has a file on disk (dropped imports have none). @param {Track} t */
export const onDisk = (t) => !!t?.path && !String(t.id).startsWith('imp-');

/**
 * The songs of a run: the ones handed in, else the library's picked rows, else the whole
 * library (up to 20,000 songs), keeping only those without synced lyrics.
 * @param {ToolsCtx} c
 * @param {{tracks?: Track[], all?: boolean}} [a]
 * @returns {Promise<Track[]>}
 */
export async function songsFor(c, a = {}) {
  /** @type {Track[]} */
  let list = Array.isArray(a.tracks) ? a.tracks : [];
  if (!list.length && !a.all) {
    const L = c.ui();
    if (L?.showing?.() && L.view.selection().ranges?.length) list = await L.pickedTracks();
  }
  if (!list.length) list = await everything(c);
  list = list.filter(onDisk);
  if (!c.bridge || !list.length) return list;
  /** @type {Track[]} */
  const out = [];
  for (let i = 0; i < list.length; i += 500) {
    const part = list.slice(i, i + 500);
    const flags = await c.bridge.synced(part.map((t) => ({ path: t.path, artist: t.artist, title: t.title, duration: t.duration })));
    part.forEach((t, k) => !flags[k] && out.push(t));
  }
  return out;
}

/** @param {ToolsCtx} c @returns {Promise<Track[]>} */
async function everything(c) {
  /** @type {Track[]} */
  const out = [];
  for (let offset = 0; offset < 20000; offset += 5000) {
    const page = await c.library().tracks({ offset, limit: 5000, sort: 'album' });
    out.push(...page.items);
    if (offset + page.items.length >= page.total || !page.items.length) break;
  }
  return out;
}

/** The library's songs for the import matcher. @param {ToolsCtx} c */
export const librarySongs = (c) => everything(c).then((l) => l.filter(onDisk));
