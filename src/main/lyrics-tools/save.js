/* Writes lyrics the user reviewed. The text is parsed and written again here, so whatever
   the renderer sends (an AI reply, a tapped doc, an imported file) reaches the disk only as
   valid LRC, and only as an .lrc file in one of two places main works out itself: beside
   the audio file, or "Artist - Title.lrc" in the app's lyrics folder. */
import { stat, copyFile, readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { parseLrcDetailed } from '../../shared/lyrics/lrc.js';
import { writeLrc } from '../../shared/lyrics/lrc-write.js';
import { sidecarPath, storeName } from '../../shared/lyrics-tools/targets.js';
import { writeAtomic } from '../lyrics/offset.js';
import { AUDIO_EXT } from '../app/kinds.js';
import { AUDIO_EXTENSIONS } from '../../shared/tags/index.js';

/* lyrics are written only for a song: an .lrc beside any other kind of file is refused */
const AUDIO = new Set([...AUDIO_EXT, ...AUDIO_EXTENSIONS].map((e) => String(e).replace(/^\./, '').toLowerCase()));

/** Errors that mean "this folder cannot be written": the lyrics go to the store instead. */
const READ_ONLY = new Set(['EACCES', 'EPERM', 'EROFS']);

/**
 * @typedef {object} SaveRequest
 * @property {string} audio       the song's file
 * @property {'music' | 'store'} where
 * @property {string} lrc         LRC text
 * @property {string} [artist]    for the store's file name
 * @property {string} [title]
 * @typedef {{file: string, where: 'music' | 'store', moved: boolean}} SaveResult
 */

/**
 * @param {SaveRequest} r
 * @param {{storeDir: string}} o
 * @returns {Promise<SaveResult>}
 */
export async function saveLyrics(r, o) {
  const st = await stat(r.audio).catch(() => null);
  if (!st?.isFile()) throw new Error('not a file');
  if (!AUDIO.has(extname(r.audio).slice(1).toLowerCase())) throw new Error('not an audio file');
  const { doc } = parseLrcDetailed(String(r.lrc));
  if (!doc.lines.some((l) => l.text)) throw new Error('no lyrics');
  const text = writeLrc(doc);
  const toStore = async () => {
    const name = storeName(r.artist, r.title);
    if (!name) throw new Error('a song needs a title to be saved in the lyrics folder');
    const file = join(o.storeDir, name);
    await put(file, text);
    return file;
  };
  if (r.where === 'store') return { file: await toStore(), where: 'store', moved: false };
  const file = sidecarPath(r.audio);
  try {
    await put(file, text);
    return { file, where: 'music', moved: false };
  } catch (e) {
    if (!READ_ONLY.has(/** @type {any} */ (e)?.code)) throw e;
    return { file: await toStore(), where: 'store', moved: true };
  }
}

/**
 * Replacing someone's .lrc keeps the old one once as .lrc.bak, so nothing is lost.
 * @param {string} file @param {string} text
 */
async function put(file, text) {
  const old = await readFile(file, 'utf8').catch(() => null);
  if (old === text) return;
  if (old !== null && !(await stat(`${file}.bak`).catch(() => null))) await copyFile(file, `${file}.bak`);
  await writeAtomic(file, text);
}
