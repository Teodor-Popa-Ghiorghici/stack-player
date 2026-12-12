/* Finds a track's lyrics, first hit wins: synced lyrics inside the audio file, a sidecar
   .lrc beside it, the app's lyrics store (<userData>/lyrics/), plain lyrics inside the file.
   Main only reads; the renderer parses (src/shared/lyrics) and shows. */
import { readdir, readFile, open, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createLrcIndex } from '../../shared/lyrics/match.js';
import { readFileTags } from '../library/read-file.js';
import { readOffsets } from './offset.js';

/** A bigger .lrc is not lyrics. */
export const MAX_LRC_BYTES = 1024 * 1024;
/* reading every .lrc header in a huge folder would stall a track change */
const MAX_HEADERS = 200;
const HEAD_BYTES = 4096;

/**
 * @typedef {'embedded-synced' | 'sidecar' | 'store' | 'embedded' | 'none'} LyricsSource
 * @typedef {object} Found
 * @property {LyricsSource} source
 * @property {string} [lrc]      LRC text (sidecar, store, or LRC kept in a lyrics tag)
 * @property {{ms: number, text: string}[]} [synced]   ID3 SYLT lines
 * @property {string} [plain]    unsynced text from a tag
 * @property {string} [file]     the .lrc it came from
 * @property {number} [offsetMs] saved offset for lyrics inside the audio file
 * @typedef {{path: string, artist?: string, title?: string, duration?: number}} TrackRef
 */

/** A lyrics tag holding LRC (common in FLAC/Vorbis LYRICS) counts as synced. */
export const looksSynced = (/** @type {string} */ s) => /^[ \t]*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/m.test(s);

/**
 * @param {TrackRef} track
 * @param {{storeDir: string}} o
 * @returns {Promise<Found>}
 */
export async function findLyrics(track, o) {
  const tags = await embedded(track.path);
  const offset = async () => {
    const ms = (await readOffsets(o.storeDir))[track.path];
    return Number.isFinite(ms) ? { offsetMs: ms } : {};
  };
  if (tags.synced?.length) return { source: 'embedded-synced', synced: tags.synced, ...(await offset()) };
  if (tags.text && looksSynced(tags.text)) return { source: 'embedded-synced', lrc: tags.text, ...(await offset()) };
  const side = await sidecar(track);
  if (side) return { source: 'sidecar', file: side, lrc: await readLrc(side) };
  const kept = await stored(track, o.storeDir);
  if (kept) return { source: 'store', file: kept, lrc: await readLrc(kept) };
  if (tags.text?.trim()) return { source: 'embedded', plain: tags.text, ...(await offset()) };
  return { source: 'none' };
}

/** @param {string} path @returns {Promise<{text?: string, synced?: {ms: number, text: string}[]}>} */
async function embedded(path) {
  try {
    const r = await readFileTags(path, false);
    return r.result?.tags.lyrics || {};
  } catch {
    return {};
  }
}

/** @param {string} file */
export async function readLrc(file) {
  const st = await stat(file);
  if (st.size > MAX_LRC_BYTES) throw new Error(`lyrics file too large: ${st.size} bytes`);
  return readFile(file, 'utf8');
}

/** @param {string} dir @returns {Promise<string[]>} */
async function lrcFiles(dir) {
  try {
    const names = await readdir(dir);
    return names.filter((n) => n.toLowerCase().endsWith('.lrc')).map((n) => join(dir, n));
  } catch {
    return [];
  }
}

/** Same base name first; otherwise [ar:]/[ti:]/[length:] read from each file's head. @param {TrackRef} track */
async function sidecar(track) {
  const files = await lrcFiles(dirname(track.path));
  if (!files.length) return null;
  const quick = createLrcIndex(files.map((path) => ({ path }))).match({ path: track.path });
  if (quick) return quick.path;
  if (!track.title || files.length > MAX_HEADERS) return null;
  const heads = await Promise.all(files.map(header));
  return createLrcIndex(heads).match(track)?.path ?? null;
}

/** "Artist - Title.lrc" in the store. @param {TrackRef} track @param {string} storeDir */
async function stored(track, storeDir) {
  const files = await lrcFiles(storeDir);
  if (!files.length || !track.title) return null;
  return createLrcIndex(files.map((path) => ({ path })), { lyricsDirs: [storeDir] }).match(track)?.path ?? null;
}

/** @param {string} path @returns {Promise<import('../../shared/lyrics/match.js').LrcCandidate>} */
async function header(path) {
  try {
    const fh = await open(path, 'r');
    try {
      const b = Buffer.alloc(HEAD_BYTES);
      const { bytesRead } = await fh.read(b, 0, HEAD_BYTES, 0);
      return { path, ...headerTags(b.subarray(0, bytesRead).toString('utf8')) };
    } finally {
      await fh.close();
    }
  } catch {
    return { path };
  }
}

/** @param {string} text @returns {{artist?: string, title?: string, length?: number}} */
export function headerTags(text) {
  /** @type {{artist?: string, title?: string, length?: number}} */
  const out = {};
  for (const m of text.matchAll(/^[ \t]*\[(ar|ti|length):([^\]\r\n]*)\]/gim)) {
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'ar') out.artist ??= v;
    else if (k === 'ti') out.title ??= v;
    else {
      const p = v.split(':').map(Number);
      const s = p.length === 2 ? p[0] * 60 + p[1] : p[0];
      if (Number.isFinite(s)) out.length ??= s;
    }
  }
  return out;
}
