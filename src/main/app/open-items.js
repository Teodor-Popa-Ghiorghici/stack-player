/* Turns opened paths (command line, second instance, drag-and-drop) into what the
   renderer needs: tracks for the queue, plus .lrc and .stacktheme files for the areas
   that read them (B13, B18). Folders are walked; playlists are read. */
import { stat, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { classify, naturalCompare } from './kinds.js';
import { parseM3u } from './m3u.js';
import { probe } from './probe.js';

/** a folder dropped by mistake (a whole drive) must not hang the app */
export const MAX_TRACKS = 20000;
const MAX_DEPTH = 12;

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {{tracks: Track[], lyrics: string[], themes: string[], skipped: string[]}} OpenItems */

/** @param {string[]} paths @returns {Promise<OpenItems>} */
export async function resolveOpen(paths) {
  /** @type {OpenItems} */
  const out = { tracks: [], lyrics: [], themes: [], skipped: [] };
  /** @type {{path: string, title?: string, duration?: number}[]} */
  const audio = [];
  for (const p of paths) await add(p, undefined, 0, audio, out);
  for (const a of audio.slice(0, MAX_TRACKS)) out.tracks.push(await toTrack(a));
  return out;
}

/**
 * @param {string} p @param {{title?: string, duration?: number} | undefined} info
 * @param {number} depth @param {{path: string}[]} audio @param {OpenItems} out
 */
async function add(p, info, depth, audio, out) {
  if (audio.length >= MAX_TRACKS) return;
  const st = await stat(p).catch(() => null);
  const kind = st && classify(p, st.isDirectory());
  if (!st || !kind) return void out.skipped.push(p);
  if (kind === 'audio') audio.push({ path: p, ...info });
  else if (kind === 'lyrics') out.lyrics.push(p);
  else if (kind === 'theme') out.themes.push(p);
  else if (kind === 'playlist' && depth < 2) {
    const text = await readFile(p, 'utf8').catch(() => '');
    for (const e of parseM3u(text, dirname(p))) {
      const { path, ...rest } = e;
      await add(path, rest, depth + 1, audio, out);
    }
  } else if (kind === 'folder' && depth < MAX_DEPTH) {
    const entries = await readdir(p, { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => naturalCompare(a.name, b.name));
    /* only audio inside folders; a stray .lrc or playlist there is not an open request */
    for (const d of entries) {
      if (d.name.startsWith('.')) continue;
      const child = join(p, d.name);
      if (d.isDirectory()) await add(child, undefined, depth + 1, audio, out);
      else if (classify(child, false) === 'audio' && audio.length < MAX_TRACKS)
        audio.push({ path: child });
    }
  }
}

/** @param {{path: string, title?: string, duration?: number}} a @returns {Promise<Track>} */
async function toTrack(a) {
  const pr = await probe(a.path);
  return {
    id: `file:${a.path}`,
    path: a.path,
    title: a.title || basename(a.path, extname(a.path)),
    artist: '',
    album: basename(dirname(a.path)),
    ...pr,
    duration: pr.duration || a.duration || 0,
  };
}
