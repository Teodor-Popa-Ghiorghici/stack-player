/* Library. Real version: B05 (core, main side) and B10 (UI). Every query is paged so
   a 100,000-track library never crosses IPC at once. FakeLibrary below serves a
   fixture (fixtures/library-fake.json, made by `npm run fixtures`) with the same API. */
import { createBus } from './events.js';

/**
 * @typedef {object} Track
 * @property {string} id
 * @property {string} path         absolute file path
 * @property {string} title
 * @property {string} artist
 * @property {string} album
 * @property {string} [albumArtist]
 * @property {string} [albumId]   B10: the Album id it belongs to
 * @property {number} [trackNo]
 * @property {number} [discNo]
 * @property {number} [year]
 * @property {string} [genre]
 * @property {number} duration     seconds
 * @property {string} [codec]      'flac', 'mp3' ...
 * @property {number} [sampleRate]
 * @property {number} [bitDepth]
 * @property {number} [channels]
 * @property {string} [coverId]
 * @property {number} [rating]     0..5 (B16: in halves)
 * @property {number} [playedAt]   B16: ms since 1970, on a listening-log row
 * @property {{trackGain?: number, trackPeak?: number, albumGain?: number, albumPeak?: number}} [gain]
 */
/** @typedef {{id: string, title: string, artist: string, year?: number, trackCount: number, duration: number, coverId?: string}} Album */
/** @typedef {{id: string, name: string, albumCount: number, trackCount: number}} Artist */
/** @typedef {{path: string, name: string, trackCount: number, children: number}} Folder */
/** @typedef {'title' | 'artist' | 'album' | 'year' | 'added' | 'duration' | 'plays'} SortKey */
/** @typedef {{offset?: number, limit?: number, sort?: SortKey, desc?: boolean, artistId?: string, albumId?: string, folder?: string, genre?: string, year?: number, composer?: string, label?: string, minRating?: number}} Query */
/** B10: a value of a facet (genre, year, composer, label) and how many tracks have it */
/** @typedef {{key: string, name: string, trackCount: number}} Facet */
/** @template T @typedef {{items: T[], total: number, offset: number}} Page */

/**
 * @typedef {object} Library
 * @property {(q?: Query) => Promise<Page<Track>>} tracks
 * @property {(q?: Query) => Promise<Page<Album>>} albums
 * @property {(q?: Query) => Promise<Page<Artist>>} artists
 * @property {(path?: string) => Promise<Folder[]>} folders   children of path; roots when omitted
 * @property {(id: string) => Promise<Track | null>} track
 * @property {(text: string, limit?: number) => Promise<{tracks: Track[], albums: Album[], artists: Artist[]}>} search
 * @property {(coverId: string, size: number) => Promise<string | null>} cover  a stack:// or blob: URL
 * @property {import('./events.js').Bus<{changed: {added: number, removed: number, updated: number}, scan: {done: number, total: number}}>} events
 * @property {(kind: 'genre' | 'year' | 'composer' | 'label') => Promise<Facet[]>} [facets]   B10
 */

export const DEFAULT_LIMIT = 200;

/** @param {string} s */
const norm = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** @template T @param {T[]} list @param {Query} q @returns {Page<T>} */
function page(list, q) {
  const offset = Math.max(0, q.offset || 0);
  const limit = Math.max(1, Math.min(q.limit || DEFAULT_LIMIT, 5000));
  return { items: list.slice(offset, offset + limit), total: list.length, offset };
}

/** @param {any} a @param {any} b */
const cmp = (a, b) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a ?? '').localeCompare(String(b ?? ''));

/**
 * @param {{tracks: Track[]}} data
 * @returns {Library}
 */
export function createFakeLibrary(data) {
  const tracks = [...data.tracks];
  const byId = new Map(tracks.map((t) => [t.id, t]));
  /** @type {Map<string, Album>} */
  const albums = new Map();
  /** @type {Map<string, Artist & {albums: Set<string>}>} */
  const artists = new Map();
  for (const t of tracks) {
    const aid = albumId(t);
    const al = albums.get(aid) || {
      id: aid,
      title: t.album,
      artist: t.albumArtist || t.artist,
      year: t.year,
      trackCount: 0,
      duration: 0,
      coverId: t.coverId,
    };
    al.trackCount++;
    al.duration += t.duration;
    albums.set(aid, al);
    const rid = artistId(t.albumArtist || t.artist);
    const ar = artists.get(rid) || {
      id: rid,
      name: t.albumArtist || t.artist,
      albumCount: 0,
      trackCount: 0,
      albums: new Set(),
    };
    ar.trackCount++;
    ar.albums.add(aid);
    ar.albumCount = ar.albums.size;
    artists.set(rid, ar);
  }
  const artistList = [...artists.values()].map(({ albums: _a, ...rest }) => rest);

  /* B10: the same query a page at a time sorts once, not once per page */
  /** @type {Map<string, Track[]>} */
  const memo = new Map();
  /** @param {Query} q */
  function filtered(q) {
    const key = JSON.stringify({ ...q, offset: 0, limit: 0 });
    let l = memo.get(key);
    if (!l) {
      if (memo.size > 20) memo.clear();
      memo.set(key, (l = sortedFor(q)));
    }
    return l;
  }
  /** @param {Query} q */
  function sortedFor(q) {
    let l = tracks;
    if (q.albumId) l = l.filter((t) => albumId(t) === q.albumId);
    if (q.artistId) l = l.filter((t) => artistId(t.albumArtist || t.artist) === q.artistId);
    if (q.folder) l = l.filter((t) => t.path.startsWith(q.folder + '/'));
    if (q.genre != null) l = l.filter((t) => t.genre === q.genre);
    if (q.year != null) l = l.filter((t) => t.year === Number(q.year));
    if (q.minRating != null) l = l.filter((t) => (t.rating || 0) >= Number(q.minRating));
    if (q.composer != null || q.label != null) l = [];
    const key = q.sort || 'artist';
    const by = /** @type {Record<string, (t: Track) => unknown>} */ ({
      title: (t) => t.title,
      artist: (t) =>
        `${t.albumArtist || t.artist}\u0000${t.album}\u0000${String(t.discNo || 1).padStart(3, '0')}${String(t.trackNo || 0).padStart(4, '0')}`,
      album: (t) => `${t.album}\u0000${String(t.trackNo || 0).padStart(4, '0')}`,
      year: (t) => t.year || 0,
      added: (t) => t.id,
      duration: (t) => t.duration,
      plays: (t) => t.id,
    })[key];
    l = [...l].sort((a, b) => cmp(by(a), by(b)));
    return q.desc ? l.reverse() : l;
  }

  return {
    events: createBus(),
    tracks: async (q = {}) => page(filtered(q), q),
    albums: async (q = {}) =>
      page(
        [...albums.values()]
          .filter((a) => !q.artistId || artistId(a.artist) === q.artistId)
          .sort((a, b) => cmp(a.artist + a.title, b.artist + b.title)),
        q,
      ),
    artists: async (q = {}) =>
      page(
        [...artistList].sort((a, b) => cmp(a.name, b.name)),
        q,
      ),
    async folders(path) {
      /* '/music/a/b.flac' -> roots ['/music']; 'C:/Music/a.flac' -> roots ['C:'] */
      const base = path ? path.split('/') : null;
      /** @type {Map<string, Folder>} */
      const out = new Map();
      for (const t of tracks) {
        const segs = t.path.split('/');
        const depth = base ? base.length + 1 : segs[0] === '' ? 2 : 1;
        if (base && base.some((s, i) => segs[i] !== s)) continue;
        if (segs.length <= depth) continue;
        const p = segs.slice(0, depth).join('/');
        const f = out.get(p) || { path: p, name: segs[depth - 1], trackCount: 0, children: 0 };
        f.trackCount++;
        if (segs.length > depth + 1) f.children = 1;
        out.set(p, f);
      }
      return [...out.values()].sort((a, b) => cmp(a.name, b.name));
    },
    track: async (id) => byId.get(id) || null,
    async search(text, limit = 50) {
      const words = norm(text).split(/\s+/).filter(Boolean);
      const hit = (/** @type {string} */ s) => words.every((w) => norm(s).includes(w));
      return {
        tracks: tracks.filter((t) => hit(`${t.title} ${t.artist} ${t.album}`)).slice(0, limit),
        albums: [...albums.values()].filter((a) => hit(`${a.title} ${a.artist}`)).slice(0, limit),
        artists: artistList.filter((a) => hit(a.name)).slice(0, limit),
      };
    },
    cover: async () => null,
    /* B10: genres and years from the tracks; the fake has no composers or labels */
    async facets(kind) {
      /** @type {Map<string, number>} */
      const n = new Map();
      for (const t of tracks) {
        const v = kind === 'genre' ? t.genre : kind === 'year' ? t.year : undefined;
        if (v != null && v !== '') n.set(String(v), (n.get(String(v)) || 0) + 1);
      }
      const list = [...n.entries()].map(([k, c]) => ({ key: k, name: k, trackCount: c }));
      return kind === 'year' ? list.sort((a, b) => Number(b.key) - Number(a.key)) : list.sort((a, b) => cmp(a.name.toLowerCase(), b.name.toLowerCase()));
    },
  };
}

/** @param {Track} t */
export const albumId = (t) => `al:${norm(t.albumArtist || t.artist)}|${norm(t.album)}`;
/** @param {string} name */
export const artistId = (name) => `ar:${norm(name)}`;
