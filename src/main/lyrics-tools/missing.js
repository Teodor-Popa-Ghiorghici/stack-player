/* Which songs still need synced lyrics: everything B13's lookup would not show synced. */
import { findLyrics, looksSynced } from '../lyrics/find.js';

/** @typedef {import('../lyrics/find.js').TrackRef} TrackRef */

/**
 * @param {TrackRef} track
 * @param {{storeDir: string}} o
 * @returns {Promise<boolean>}
 */
export async function hasSynced(track, o) {
  try {
    const f = await findLyrics(track, o);
    if (f.source === 'embedded-synced') return true;
    return !!f.lrc && looksSynced(f.lrc);
  } catch {
    return false;
  }
}

/**
 * @param {TrackRef[]} tracks
 * @param {{storeDir: string}} o
 * @returns {Promise<boolean[]>}  true where synced lyrics exist, in order
 */
export async function syncedFlags(tracks, o) {
  /** @type {boolean[]} */
  const out = [];
  for (let i = 0; i < tracks.length; i += 16) out.push(...(await Promise.all(tracks.slice(i, i + 16).map((t) => hasSynced(t, o)))));
  return out;
}
