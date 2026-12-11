/* Places: everything the library screen can show, named by an id ('albums', 'album:<id>',
   'genre:Rock', 'folder:C:/Music', 'search:night' ...). A place says how it is laid out and
   pages its rows; rows are tracks, albums, artists, facet values, folders or disc heads. */
import { byDisc } from '../../shared/library-view/album.js';

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../contracts/library.js').Album} Album */
/** @typedef {import('../../contracts/library.js').Query} Query */
/**
 * @typedef {{type: 'track', track: Track} | {type: 'album', album: Album}
 *   | {type: 'artist', artist: import('../../contracts/library.js').Artist}
 *   | {type: 'facet', kind: string, facet: import('../../contracts/library.js').Facet}
 *   | {type: 'folder', folder: import('../../contracts/library.js').Folder}
 *   | {type: 'disc', disc: number, duration: number, count: number}} Item
 */
/**
 * @typedef {{title: string, subtitle?: string, coverId?: string, tracks?: Track[]}} PageInfo
 */
/**
 * @typedef {object} Place
 * @property {string} id
 * @property {'grid' | 'list' | 'table'} layout
 * @property {string} title
 * @property {string} [subtitle]
 * @property {string | null} parent      where Back goes
 * @property {boolean} sortable          a track table that follows library.sort
 * @property {(offset: number, limit: number) => Promise<{items: Item[], total: number}>} fetch
 * @property {() => Promise<PageInfo>} [info]   a title known only after a query (an artist's or album's page)
 * @property {Query} [query]             a track list's query (play all, drag, select all)
 * @property {{label: string, cmd: string, args?: unknown}[]} [actions]  B16: more head buttons
 * @property {string[]} [columns]        B16: its own track columns (history adds when played)
 * @property {(host: HTMLElement) => void} [render]  B16: a page drawn by its area, not a list
 */

/** B16: places other areas add, by kind ('playlist', 'smart', 'history' ...): kind -> maker */
/** @type {Map<string, (id: string, arg: string, d: Parameters<typeof placeFor>[1]) => Place>} */
export const EXTRA_PLACES = new Map();
/** B16: sidebar drop targets other areas add: place kind -> command run with {target, tracks} */
/** @type {Map<string, string>} */
export const EXTRA_DROPS = new Map();
/** B16: right-click menu entries other areas add, given the place showing */
/** @type {((placeId: string) => ({label: string, id: string, args?: unknown} | '-')[])[]} */
export const MENU_EXTRA = [];

/** Library views in the sidebar, in order. */
export const VIEWS = ['albums', 'artists', 'genres', 'years', 'composers', 'folders', 'tracks'];
/** Track-list sources in the sidebar, in order. */
export const SOURCES = ['favourites', 'recent', 'played', 'queue'];
const FACETS = /** @type {Record<string, 'genre' | 'year' | 'composer' | 'label'>} */ ({ genres: 'genre', years: 'year', composers: 'composer', labels: 'label' });

/** 'folder:C:/x' -> ['folder', 'C:/x'] @param {string} id */
export const splitId = (id) => {
  const i = id.indexOf(':');
  return i < 0 ? [id, ''] : [id.slice(0, i), id.slice(i + 1)];
};

/** @template T @param {T[]} list @param {number} offset @param {number} limit */
const slice = (list, offset, limit) => ({ items: list.slice(offset, offset + limit), total: list.length });
/** @template T @param {() => Promise<T>} fn */
const once = (fn) => {
  /** @type {Promise<T> | null} */
  let p = null;
  return () => (p ??= fn());
};

/**
 * @param {string} id
 * @param {{lib: import('../../contracts/library.js').Library, t: (k: string, p?: any) => string,
 *   sort: () => {sort: import('../../contracts/library.js').SortKey, desc: boolean},
 *   queue: () => Track[], roots?: () => string[]}} d
 * @returns {Place}
 */
export function placeFor(id, d) {
  const { lib, t } = d;
  const [kind, arg] = splitId(id);
  const extra = EXTRA_PLACES.get(kind);
  if (extra) return extra(id, arg, d);
  /** @param {Query} q @param {boolean} [own] fixed sort */
  const tracks = (q, own) => {
    const qq = () => (own ? q : { ...q, ...d.sort() });
    return {
      layout: /** @type {'table'} */ ('table'),
      sortable: !own,
      get query() {
        return qq();
      },
      /** @param {number} offset @param {number} limit */
      fetch: async (offset, limit) => {
        const p = await lib.tracks({ ...qq(), offset, limit });
        return { items: p.items.map((tr) => ({ type: /** @type {'track'} */ ('track'), track: tr })), total: p.total };
      },
    };
  };
  const title = (/** @type {string} */ k) => t(`library:place.${k}`);

  if (kind === 'albums')
    return {
      id, title: title('albums'), parent: null, layout: 'grid', sortable: false,
      fetch: async (offset, limit) => {
        const p = await lib.albums({ offset, limit });
        return { items: p.items.map((a) => ({ type: /** @type {'album'} */ ('album'), album: a })), total: p.total };
      },
    };
  if (kind === 'artists')
    return {
      id, title: title('artists'), parent: null, layout: 'list', sortable: false,
      fetch: async (offset, limit) => {
        const p = await lib.artists({ offset, limit });
        return { items: p.items.map((a) => ({ type: /** @type {'artist'} */ ('artist'), artist: a })), total: p.total };
      },
    };
  if (FACETS[kind]) {
    const all = once(async () => (lib.facets ? await lib.facets(FACETS[kind]) : []));
    return {
      id, title: title(kind), parent: null, layout: 'list', sortable: false,
      fetch: async (offset, limit) => slice((await all()).map((f) => ({ type: /** @type {'facet'} */ ('facet'), kind: FACETS[kind], facet: f })), offset, limit),
    };
  }
  if (kind === 'genre' || kind === 'composer' || kind === 'label')
    return { id, title: arg, subtitle: title(kind), parent: kind === 'label' ? null : `${kind}s`, ...tracks({ [kind]: arg }) };
  if (kind === 'year') return { id, title: arg, subtitle: title('year'), parent: 'years', ...tracks({ year: Number(arg) }) };
  if (kind === 'tracks') return { id, title: title('tracks'), parent: null, ...tracks({}) };
  if (kind === 'favourites') return { id, title: title('favourites'), parent: null, ...tracks({ minRating: 4 }) };
  if (kind === 'recent') return { id, title: title('recent'), parent: null, ...tracks({ sort: 'added', desc: true }, true) };
  if (kind === 'played') return { id, title: title('played'), parent: null, ...tracks({ sort: 'plays', desc: true }, true) };
  if (kind === 'artist-tracks') return { id, title: title('allTracks'), parent: `artist:${arg}`, ...tracks({ artistId: arg }) };
  if (kind === 'queue')
    return {
      id, title: title('queue'), parent: null, layout: 'table', sortable: false,
      fetch: async (offset, limit) => slice(d.queue().map((tr) => ({ type: /** @type {'track'} */ ('track'), track: tr })), offset, limit),
    };
  if (kind === 'artist')
    return {
      id, title: '', parent: 'artists', layout: 'grid', sortable: false, query: { artistId: arg },
      info: async () => ({ title: (await lib.artists({ limit: 5000 })).items.find((a) => a.id === arg)?.name || '' }),
      fetch: async (offset, limit) => {
        const p = await lib.albums({ artistId: arg, offset, limit });
        return { items: p.items.map((a) => ({ type: /** @type {'album'} */ ('album'), album: a })), total: p.total };
      },
    };
  if (kind === 'album') return albumPlace(id, arg, d);
  if (kind === 'folders' || kind === 'folder') return folderPlace(id, arg, d);
  if (kind === 'search') return searchPlace(id, arg, d);
  return placeFor('albums', d);
}

/** An album's tracks, with a head row per disc when there is more than one.
 * @param {string} id @param {string} albumId @param {Parameters<typeof placeFor>[1]} d @returns {Place} */
function albumPlace(id, albumId, d) {
  const all = once(async () => (await d.lib.tracks({ albumId, sort: 'album', limit: 5000 })).items);
  const rows = once(async () => {
    const discs = byDisc(await all());
    /** @type {Item[]} */
    const out = [];
    for (const g of discs) {
      if (discs.length > 1) out.push({ type: 'disc', disc: g.disc, duration: g.duration, count: g.tracks.length });
      for (const tr of g.tracks) out.push({ type: 'track', track: tr });
    }
    return out;
  });
  return {
    id, title: '', parent: 'albums', layout: 'table', sortable: false, query: { albumId, sort: 'album' },
    fetch: async (offset, limit) => slice(await rows(), offset, limit),
    async info() {
      const tr = await all();
      const f = tr[0];
      return { title: f?.album || '', subtitle: f ? f.albumArtist || f.artist : '', coverId: tr.find((x) => x.coverId)?.coverId, tracks: tr };
    },
  };
}

/** The library folders, or one folder: its subfolders first, then every track under it.
 * @param {string} id @param {string} path @param {Parameters<typeof placeFor>[1]} d @returns {Place} */
function folderPlace(id, path, d) {
  const subs = once(async () => (await d.lib.folders(path || undefined)).map((f) => ({ type: /** @type {'folder'} */ ('folder'), folder: f })));
  const parentOf = (/** @type {string} */ p) => p.slice(0, Math.max(0, p.lastIndexOf('/')));
  return {
    id,
    title: path ? path.slice(path.lastIndexOf('/') + 1) || path : d.t('library:place.folders'),
    subtitle: path || undefined,
    /* a library folder's Back is the folders list, never its parent on disk */
    parent: path ? (parentOf(path) && !(d.roots?.() || []).includes(path) ? `folder:${parentOf(path)}` : 'folders') : null,
    layout: path ? 'table' : 'list',
    sortable: !!path,
    query: path ? { folder: path } : undefined,
    fetch: async (offset, limit) => {
      const s = await subs();
      if (!path) return slice(s, offset, limit);
      /** @type {Item[]} */
      const items = s.slice(offset, offset + limit);
      const from = Math.max(0, offset - s.length);
      const want = limit - items.length;
      const p = await d.lib.tracks({ folder: path, ...d.sort(), offset: from, limit: Math.max(1, want) });
      if (want > 0) items.push(...p.items.map((tr) => ({ type: /** @type {'track'} */ ('track'), track: tr })));
      return { items, total: s.length + p.total };
    },
  };
}

/** Results while typing: artists, then albums, then tracks, in one list.
 * @param {string} id @param {string} text @param {Parameters<typeof placeFor>[1]} d @returns {Place} */
function searchPlace(id, text, d) {
  const res = once(async () => {
    const r = await d.lib.search(text, 200);
    /** @type {Item[]} */
    const out = [];
    /* a few artists and albums on top, so the tracks are on the first screen too */
    for (const a of r.artists.slice(0, 5)) out.push({ type: 'artist', artist: a });
    for (const a of r.albums.slice(0, 8)) out.push({ type: 'album', album: a });
    for (const tr of r.tracks) out.push({ type: 'track', track: tr });
    return out;
  });
  return {
    id, title: d.t('library:place.search', { text }), parent: null, layout: 'table', sortable: false,
    fetch: async (offset, limit) => slice(await res(), offset, limit),
  };
}
