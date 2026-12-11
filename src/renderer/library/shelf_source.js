/* The face's shelf, filled through the library contract: every track becomes one of the
   gift's disc records ({name, artist, album, dur, folder, art ...}), so the face and the
   library tab are the gift's code reading the gift's shapes. A disc's folder is the folder
   its file is in. Loaded a page at a time; B10 replaces this with a paged UI. */
import { makeArt } from '../face/art.js';

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../contracts/library.js').Library} Library */

const TINTS = ['green', 'cyan', 'amber', 'white', 'red'];
/** @param {string} s */
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
/** @param {string} p */
const dirOf = (p) => {
  const s = p.split(/[\\/]/);
  return s.length > 1 ? s[s.length - 2] : '';
};

/** @type {Map<string, HTMLCanvasElement>} */
const ARTS = new Map();

/** @param {Track} t @param {string} src  which library it came from */
export function discOf(t, src) {
  const key = `${t.albumArtist || t.artist}\u0000${t.album || dirOf(t.path)}`;
  const tint = TINTS[hash(key) % TINTS.length];
  const d = {
    id: t.id,
    track: t,
    src,
    name: t.title,
    artist: t.artist,
    album: t.album,
    genre: t.genre || '',
    year: t.year || null,
    no: t.trackNo || null,
    dur: t.duration || 0,
    folder: dirOf(t.path).toUpperCase() || null,
    tint,
    imported: src === 'imports',
  };
  /* one picture per album, made the first time a row or the disc needs it */
  Object.defineProperty(d, 'art', {
    enumerable: false,
    get() {
      let a = ARTS.get(key);
      if (!a) ARTS.set(key, (a = makeArt(key, tint)));
      return a;
    },
  });
  return d;
}

/** @param {Library} lib @param {string} src */
export async function loadAll(lib, src) {
  const out = [];
  for (let offset = 0; ;) {
    const p = await lib.tracks({ offset, limit: 2000, sort: 'artist' });
    out.push(...p.items.map((t) => discOf(t, src)));
    offset += p.items.length;
    if (!p.items.length || offset >= p.total) break;
  }
  return out;
}
