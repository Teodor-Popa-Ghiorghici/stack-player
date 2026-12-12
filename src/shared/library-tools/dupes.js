/* Duplicate finder (B26): the same song in two formats or two folders. Songs match on
   folded artist + title (a "(Remastered)" or "[Live]" tail is kept: those are different
   recordings) and lengths within 2 s. Each group lists the copy to keep first: lossless
   over lossy, then more bits, a higher rate, a higher bitrate, then the older file. */
import { fold } from '../library-model/fold.js';

/** @typedef {{id: string, path: string, title: string, artist: string, duration: number,
 *   codec?: string, sampleRate?: number, bitDepth?: number, bitrate?: number, lossless?: boolean,
 *   added?: number}} DupeTrack */
/** @typedef {{key: string, tracks: DupeTrack[], best: string}} DupeGroup */

export const LENGTH_SLACK_S = 2;
const LOSSLESS = new Set(['flac', 'alac', 'wav', 'pcm', 'aiff', 'wavpack', 'ape', 'tta', 'dsd']);

/** @param {DupeTrack} t */
export const isLossless = (t) => t.lossless ?? LOSSLESS.has(String(t.codec || '').toLowerCase());

/** Higher is better. @param {DupeTrack} t */
export function quality(t) {
  return [isLossless(t) ? 1 : 0, t.bitDepth || 0, t.sampleRate || 0, t.bitrate || 0];
}

/** Sort for "keep this one first". @param {DupeTrack} a @param {DupeTrack} b */
export function better(a, b) {
  const qa = quality(a), qb = quality(b); // prettier-ignore
  for (let i = 0; i < qa.length; i++) if (qa[i] !== qb[i]) return qb[i] - qa[i];
  return (a.added ?? 0) - (b.added ?? 0) || a.path.localeCompare(b.path);
}

/** @param {DupeTrack} t */
const songKey = (t) => `${fold(t.artist)}\u0000${fold(t.title)}`;

/**
 * Groups of two or more copies, biggest first. Within one artist+title, lengths are chained
 * by the slack (3:01, 3:02, 3:03 are one song; 3:01 and 5:40 are two).
 * @param {DupeTrack[]} tracks @returns {DupeGroup[]}
 */
export function findDupes(tracks) {
  /** @type {Map<string, DupeTrack[]>} */
  const by = new Map();
  for (const t of tracks) {
    if (!t.title.trim()) continue;
    const k = songKey(t);
    const l = by.get(k);
    if (l) l.push(t);
    else by.set(k, [t]);
  }
  /** @type {DupeGroup[]} */
  const out = [];
  for (const [k, list] of by) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.duration - b.duration);
    let run = [list[0]];
    const flush = () => {
      if (run.length > 1) {
        const sorted = run.slice().sort(better);
        out.push({ key: `${k}\u0000${Math.round(run[0].duration)}`, tracks: sorted, best: sorted[0].id });
      }
    };
    for (let i = 1; i < list.length; i++) {
      if (list[i].duration - list[i - 1].duration <= LENGTH_SLACK_S) run.push(list[i]);
      else (flush(), (run = [list[i]]));
    }
    flush();
  }
  return out.sort((a, b) => b.tracks.length - a.tracks.length || a.tracks[0].title.localeCompare(b.tracks[0].title));
}
