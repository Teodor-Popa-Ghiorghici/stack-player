/* Turns a file's tags into the row the library stores, with the fallbacks a person
   expects: file name for a missing title, folder name for a missing album. */
import { fold } from './fold.js';
import { folderOf, nameOf, stem, toSlash } from './paths.js';

/** @typedef {import('../tags/model.js').Tags} Tags */
/** @typedef {import('../tags/model.js').Tech} Tech */

/**
 * @typedef {object} TrackRecord
 * @property {string} path
 * @property {string} folder
 * @property {number} size
 * @property {number} mtime
 * @property {string} title
 * @property {string} artist
 * @property {string} album
 * @property {string} albumArtist   never empty: album artist, else artist
 * @property {string} albumKey      groups tracks into albums
 * @property {string} artistKey
 * @property {string} fingerprint   same file content in another place (move detection)
 * @property {Record<string, string | number | boolean | undefined>} extra  other tag fields
 * @property {Tech} tech
 * @property {{trackGain?: number, trackPeak?: number, albumGain?: number, albumPeak?: number}} gain
 * @property {{text?: string, synced?: {ms: number, text: string}[]}} lyrics
 * @property {string} search        folded text for the search index
 */

export const UNKNOWN_ARTIST = '';
export const VARIOUS = 'Various Artists';

/** @param {string} name @returns {string} */
export const artistKey = (name) => `ar:${fold(name)}`;
/** @param {string} albumArtist @param {string} album @param {string} folder */
export const albumKey = (albumArtist, album, folder) =>
  album ? `al:${fold(albumArtist)}|${fold(album)}` : `al:dir:${fold(folder)}`;

/**
 * @param {{path: string, size: number, mtime: number}} file
 * @param {Tags} t
 * @param {Tech} tech
 * @returns {TrackRecord}
 */
export function toRecord(file, t, tech) {
  const path = toSlash(file.path);
  const folder = folderOf(path);
  const title = t.title || stem(path);
  const artist = t.artist || UNKNOWN_ARTIST;
  const album = t.album || '';
  const albumArtist = t.albumArtist || (t.compilation ? VARIOUS : artist.split('; ')[0]);
  return {
    path,
    folder,
    size: file.size,
    mtime: file.mtime,
    title,
    artist,
    album,
    albumArtist,
    albumKey: albumKey(albumArtist, album, folder),
    artistKey: artistKey(albumArtist),
    fingerprint: fingerprint(file.size, t, tech),
    extra: {
      trackNo: t.trackNo,
      trackTotal: t.trackTotal,
      discNo: t.discNo,
      discTotal: t.discTotal,
      year: t.year,
      date: t.date,
      genre: t.genre,
      composer: t.composer,
      conductor: t.conductor,
      bpm: t.bpm,
      key: t.key,
      mood: t.mood,
      comment: t.comment,
      label: t.label,
      isrc: t.isrc,
      compilation: t.compilation,
      sortTitle: t.sort.title,
      sortArtist: t.sort.artist,
      sortAlbum: t.sort.album,
      sortAlbumArtist: t.sort.albumArtist,
      sortComposer: t.sort.composer,
    },
    tech,
    gain: t.gain,
    lyrics: t.lyrics,
    search: fold([title, artist, album, albumArtist !== artist ? albumArtist : '', t.composer || '', nameOf(path)].filter(Boolean).join(' ')),
  };
}

/** @param {number} size @param {Tags} t @param {Tech} tech */
export const fingerprint = (size, t, tech) =>
  [size, Math.round((tech.duration || 0) * 10), fold(t.title || ''), fold(t.artist || ''), fold(t.album || ''), t.trackNo || 0].join('|');
