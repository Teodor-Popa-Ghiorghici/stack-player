/* What each opened path is. One list for open-with, drag-and-drop and folder walks;
   electron-builder.yml's fileAssociations mirror it (keep both in step). */
import { extname } from 'node:path';

export const AUDIO_EXT = [
  'mp3',
  'flac',
  'wav',
  'ogg',
  'oga',
  'opus',
  'm4a',
  'aac',
  'alac',
  'aif',
  'aiff',
  'wv',
  'ape',
  'mpc',
  'dsf',
  'dff',
  'wma',
  'mka',
  'webm',
  'caf',
];
export const PLAYLIST_EXT = ['m3u8', 'm3u'];
export const LYRICS_EXT = ['lrc'];
export const THEME_EXT = ['stacktheme'];

/** @typedef {'audio' | 'folder' | 'playlist' | 'lyrics' | 'theme'} Kind */

/** @param {string} path @param {boolean} isDir @returns {Kind | null} */
export function classify(path, isDir) {
  if (isDir) return 'folder';
  const ext = extname(path).slice(1).toLowerCase();
  if (AUDIO_EXT.includes(ext)) return 'audio';
  if (PLAYLIST_EXT.includes(ext)) return 'playlist';
  if (LYRICS_EXT.includes(ext)) return 'lyrics';
  if (THEME_EXT.includes(ext)) return 'theme';
  return null;
}

/* "Track 2" before "Track 10", the way file managers sort */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** @param {string} a @param {string} b */
export const naturalCompare = (a, b) => collator.compare(a, b);
