/* What the background scan does next and what it stores (pure). Tracks without gain tags
   are measured an album at a time, so the album value can be gated over the whole album
   the way BS.1770 asks (not averaged from track values). A track with no album is its own
   album. A file that cannot be measured still gets a row, so it is not retried forever. */
import { rgGainFromLufs } from '../../../shared/dsp/replaygain.js';
import { albumLoudness } from '../../../shared/dsp/r128.js';

/**
 * @typedef {{id: number, path: string, album: string, album_key: string, fingerprint: string, sample_rate: number | null}} Candidate
 * @typedef {{lufs: number, peak: number, blocks: ArrayLike<number>}} Measure
 * @typedef {{id: number, fingerprint: string, lufs: number | null, trackGain: number | null, trackPeak: number | null,
 *   albumGain: number | null, albumPeak: number | null}} Row
 */

/** @param {Candidate[]} list @returns {Candidate[][]} albums in first-seen order */
export function groupAlbums(list) {
  /** @type {Map<string, Candidate[]>} */
  const m = new Map();
  for (const c of list) {
    const k = c.album ? `a:${c.album_key}` : `t:${c.id}`;
    const g = m.get(k);
    if (g) g.push(c);
    else m.set(k, [c]);
  }
  return [...m.values()];
}

const round = (/** @type {number} */ x) => Math.round(x * 1e6) / 1e6;

/**
 * @param {Candidate[]} album
 * @param {Map<number, Measure | Error>} measured
 * @returns {Row[]}
 */
export function albumRows(album, measured) {
  const ok = album.map((c) => measured.get(c.id)).filter((m) => m && !(m instanceof Error) && Number.isFinite(m.lufs));
  const good = /** @type {Measure[]} */ (ok);
  const aLufs = good.length ? albumLoudness(good.map((m) => m.blocks)) : -Infinity;
  const aPeak = good.length ? Math.max(...good.map((m) => m.peak)) : 0;
  const hasAlbum = Number.isFinite(aLufs);
  return album.map((c) => {
    const m = measured.get(c.id);
    if (!m || m instanceof Error || !Number.isFinite(m.lufs))
      return { id: c.id, fingerprint: c.fingerprint, lufs: null, trackGain: null, trackPeak: null, albumGain: null, albumPeak: null };
    return {
      id: c.id,
      fingerprint: c.fingerprint,
      lufs: round(m.lufs),
      trackGain: rgGainFromLufs(m.lufs),
      trackPeak: round(m.peak),
      albumGain: hasAlbum ? rgGainFromLufs(aLufs) : null,
      albumPeak: hasAlbum ? round(aPeak) : null,
    };
  });
}
