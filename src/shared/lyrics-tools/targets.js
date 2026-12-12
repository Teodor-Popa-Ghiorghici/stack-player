/* Where saved lyrics go, and the doc that is written. Pure path strings: both / and \ work,
   and the result keeps the separator of the path it came from. */
import { writeLrc } from '../lyrics/lrc-write.js';

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */

/**
 * The .lrc beside an audio file: same folder, same base name.
 * @param {string} audio
 * @returns {string}
 */
export function sidecarPath(audio) {
  const s = String(audio);
  const cut = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  const file = s.slice(cut + 1);
  const dot = file.lastIndexOf('.');
  const stem = dot > 0 ? file.slice(0, dot) : file;
  return `${s.slice(0, cut + 1)}${stem}.lrc`;
}

/* characters no Windows or Linux file name may hold, plus the store's own " - " divider */
const BAD = /[<>:"/\\|?*\u0000-\u001F\u007F]+/g;
/** @param {string | undefined} s */
const part = (s) =>
  String(s ?? '')
    .replace(BAD, ' ')
    .replace(/\s+-\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 100);

/**
 * "Artist - Title.lrc", the name B13's store lookup reads. Null without a title.
 * @param {string | undefined} artist
 * @param {string | undefined} title
 * @returns {string | null}
 */
export function storeName(artist, title) {
  const t = part(title);
  if (!t) return null;
  return `${part(artist) || '_'} - ${t}.lrc`;
}

/**
 * The LRC text to save: the doc with the track's tags filled in where it has none, and the
 * review's offset (seconds, LRC sign) on top of any offset the doc came with.
 * @param {LyricDoc} doc
 * @param {{artist?: string, title?: string, album?: string, duration?: number}} track
 * @param {number} [offset]
 * @returns {string}
 */
export function lrcFor(doc, track, offset = 0) {
  const meta = { ...doc.meta };
  if (meta.artist === undefined && track.artist) meta.artist = track.artist;
  if (meta.title === undefined && track.title) meta.title = track.title;
  if (meta.album === undefined && track.album) meta.album = track.album;
  if (meta.length === undefined && Number(track.duration) > 0) meta.length = Math.round(Number(track.duration) * 100) / 100;
  const total = Math.round(((doc.offset ?? 0) + offset) * 1000) / 1000;
  /** @type {LyricDoc} */
  const out = { ...doc, meta };
  if (total) out.offset = total;
  else delete out.offset;
  return writeLrc(out);
}
