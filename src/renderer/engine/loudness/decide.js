/* Which gain a track plays at (pure): the ReplayGain mode resolved against the queue (auto
   picks album gain inside a run of one album in track order), the user's preamps, and
   clipping prevention from the tagged peak. Measured values from the background R128 scan
   arrive in the same `track.gain` shape as tags, so they need no separate path. */
import { resolveMode, rgDecide, dbToGain } from '../../../shared/dsp/replaygain.js';

/** @typedef {import('../../../contracts/library.js').Track} Track */
/**
 * @typedef {object} LoudnessConfig
 * @property {'off' | 'track' | 'album' | 'auto'} mode
 * @property {number} preamp           dB added to tagged or measured gain
 * @property {number} untagged         dB for a track with no gain at all
 * @property {boolean} preventClipping lower the gain so the peak stays at full scale
 */

/* a broken tag (+60 dB) must not turn a quiet intro into a speaker test */
const MIN_DB = -30;
const MAX_DB = 20;

/**
 * @param {Track | null | undefined} track
 * @param {Track[]} queue
 * @param {number} index  where the track sits in the queue (-1: not in it)
 * @param {LoudnessConfig} cfg
 * @returns {{db: number, gain: number, mode: 'off' | 'track' | 'album', source: 'track' | 'album' | 'untagged' | 'off', clipLimited: boolean}}
 */
export function decideGain(track, queue, index, cfg) {
  const mode = !track ? 'off' : index >= 0 && queue[index]?.id === track.id ? resolveMode(cfg.mode, queue, index) : cfg.mode === 'auto' ? 'track' : cfg.mode;
  if (!track || mode === 'off') return { db: 0, gain: 1, mode: 'off', source: 'off', clipLimited: false };
  const d = rgDecide(track.gain, mode, { preampDb: cfg.preamp, untaggedDb: cfg.untagged, preventClipping: cfg.preventClipping });
  const db = Math.max(MIN_DB, Math.min(MAX_DB, Number.isFinite(d.gainDb) ? d.gainDb : 0));
  return { db, gain: dbToGain(db), mode, source: d.source, clipLimited: d.clipLimited };
}

/** The stage label's detail, e.g. "album -7.13 dB" or "untagged 0.00 dB". @param {ReturnType<typeof decideGain>} d */
export const gainDetail = (d) => `${d.source} ${d.db >= 0 ? '+' : ''}${d.db.toFixed(2)} dB${d.clipLimited ? ' (peak-limited)' : ''}`;
