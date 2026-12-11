/* What a picked row means in tracks: a track is itself; an album, artist, genre, year,
   composer, label or folder is every track in it. Capped at 5,000 (one queue's worth). */

/** @typedef {import('./places.js').Item} Item */
/** @typedef {import('../../contracts/library.js').Track} Track */

export const MAX = 5000;

/** @param {Item} it @returns {import('../../contracts/library.js').Query | null} */
export function queryOf(it) {
  if (it.type === 'album') return { albumId: it.album.id, sort: 'album' };
  if (it.type === 'artist') return { artistId: it.artist.id, sort: 'artist' };
  if (it.type === 'folder') return { folder: it.folder.path, sort: 'artist' };
  if (it.type === 'facet') return it.kind === 'year' ? { year: Number(it.facet.key), sort: 'artist' } : { [it.kind]: it.facet.key, sort: 'artist' };
  return null;
}

/** @param {import('../../contracts/library.js').Library} lib @param {Item[]} items @returns {Promise<Track[]>} */
export async function tracksOf(lib, items) {
  /** @type {Track[]} */
  const out = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (const it of items) {
    if (out.length >= MAX) break;
    /** @type {Track[]} */
    let add = [];
    if (it.type === 'track') add = [it.track];
    else {
      const q = queryOf(it);
      if (q) add = (await lib.tracks({ ...q, limit: MAX - out.length })).items;
    }
    for (const t of add) if (!seen.has(t.id)) seen.add(t.id), out.push(t);
  }
  return out.slice(0, MAX);
}
