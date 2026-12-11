/* ReplayGain 2: values from R128 loudness against the -18 LUFS reference, and the
   playback-side choice of which gain to apply. Peaks are linear (1.0 = full scale). */

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {'off' | 'track' | 'album' | 'auto'} RgMode */
/**
 * @typedef {object} RgOptions
 * @property {number} [preampDb]          added to tagged gain (default 0)
 * @property {number} [untaggedDb]        applied to files without any gain tag (default 0)
 * @property {boolean} [preventClipping]  lower the gain so peak * gain <= 1 (default true)
 */
/**
 * @typedef {object} RgDecision
 * @property {number} gainDb      final gain to apply
 * @property {'track' | 'album' | 'untagged' | 'off'} source
 * @property {boolean} clipLimited  true when clipping prevention lowered the gain
 */

export const RG2_REFERENCE_LUFS = -18;

/**
 * @param {number} integratedLufs
 * @returns {number} gain in dB, rounded to 0.01 like rsgain and foobar2000 write it
 */
export function rgGainFromLufs(integratedLufs) {
  if (!Number.isFinite(integratedLufs)) return 0;
  return Math.round((RG2_REFERENCE_LUFS - integratedLufs) * 100) / 100;
}

/**
 * The album key for auto mode: album name plus album artist (or artist when absent), so
 * two different "Greatest Hits" never count as one album.
 * @param {Track} t
 */
const albumKey = (t) => `${t.album}\u0000${t.albumArtist ?? t.artist}`.toLowerCase();
/** @param {Track} t */
const order = (t) => (t.discNo ?? 1) * 10000 + (t.trackNo ?? 0);

/**
 * Auto mode picks album gain when the current track sits in a run of at least two
 * queued tracks from the same album in ascending disc/track order. A queue of two whole
 * albums therefore plays each with album gain; a shuffled queue uses track gain.
 * @param {Track[]} queue
 * @param {number} index
 */
export function isAlbumRun(queue, index) {
  const t = queue[index];
  if (!t || !t.album || t.trackNo == null) return false;
  const k = albumKey(t);
  const same = (/** @type {Track | undefined} */ o) => !!o && !!o.album && albumKey(o) === k;
  const prev = queue[index - 1];
  const next = queue[index + 1];
  const withPrev = same(prev) && prev.trackNo != null && order(prev) < order(t);
  const withNext = same(next) && next.trackNo != null && order(t) < order(next);
  return withPrev || withNext;
}

/**
 * @param {RgMode} mode
 * @param {Track[]} queue
 * @param {number} index
 * @returns {'off' | 'track' | 'album'}
 */
export function resolveMode(mode, queue, index) {
  if (mode === 'auto') return isAlbumRun(queue, index) ? 'album' : 'track';
  return mode;
}

/**
 * @param {Track['gain']} tags
 * @param {'off' | 'track' | 'album'} mode   already resolved (see resolveMode)
 * @param {RgOptions} [opts]
 * @returns {RgDecision}
 */
export function rgDecide(tags, mode, opts = {}) {
  const preamp = opts.preampDb ?? 0;
  const prevent = opts.preventClipping ?? true;
  if (mode === 'off') return { gainDb: 0, source: 'off', clipLimited: false };
  const g = tags ?? {};
  /** @type {number | undefined} */
  let gain;
  /** @type {number | undefined} */
  let peak;
  /** @type {RgDecision['source']} */
  let source = 'untagged';
  /* album mode falls back to track tags when album tags are missing, and vice versa */
  if (mode === 'album' && g.albumGain != null) {
    [gain, peak, source] = [g.albumGain, g.albumPeak ?? g.trackPeak, 'album'];
  } else if (g.trackGain != null) {
    [gain, peak, source] = [g.trackGain, g.trackPeak, 'track'];
  } else if (g.albumGain != null) {
    [gain, peak, source] = [g.albumGain, g.albumPeak, 'album'];
  }
  let gainDb = gain == null ? (opts.untaggedDb ?? 0) : gain + preamp;
  let clipLimited = false;
  if (prevent && peak != null && peak > 0) {
    const max = -20 * Math.log10(peak);
    if (gainDb > max) {
      gainDb = max;
      clipLimited = true;
    }
  }
  return { gainDb, source, clipLimited };
}

/** @param {number} db */
export const dbToGain = (db) => Math.pow(10, db / 20);
