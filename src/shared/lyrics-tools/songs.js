/* Tracks to the AI prompt's songs. The manifest ids are the app's own short ids, so the
   reply never needs a file path and a path never reaches the AI. */
import { buildPrompts, BATCH_SIZE } from '../lyrics/prompt.js';

/** @typedef {import('../lyrics/prompt.js').PromptSong} PromptSong */
/** @typedef {{id: string, path: string, title?: string, artist?: string, album?: string, trackNo?: number, duration?: number}} ToolTrack */

/**
 * @template {ToolTrack} T
 * @param {T[]} tracks
 * @returns {{songs: PromptSong[], byId: Map<string, T>}}
 */
export function toPromptSongs(tracks) {
  /** @type {Map<string, T>} */
  const byId = new Map();
  const songs = tracks.map((t, i) => {
    const id = `S${String(i + 1).padStart(4, '0')}`;
    byId.set(id, t);
    return {
      id,
      artist: t.artist,
      title: t.title,
      album: t.album,
      ...(Number.isFinite(t.trackNo) ? { track: t.trackNo } : {}),
      duration: Number.isFinite(t.duration) ? Number(t.duration) : 0,
    };
  });
  return { songs, byId };
}

/**
 * The batches of a prompt run: each with its songs and its prompt text.
 * @param {PromptSong[]} songs
 * @param {'lyrics' | 'sources'} mode
 * @param {number} [size]
 * @returns {{songs: PromptSong[], prompt: string}[]}
 */
export function batches(songs, mode, size = BATCH_SIZE) {
  const prompts = buildPrompts(songs, { mode, batchSize: size });
  return prompts.map((prompt, i) => ({ songs: songs.slice(i * size, (i + 1) * size), prompt }));
}
