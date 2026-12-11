/* Sidecar matcher: which .lrc belongs to a track. Tried in order, first hit wins:
   1. same folder, same base name (Song.flac -> Song.lrc)
   2. a lyrics folder holding "Artist - Title.lrc"
   3. normalized artist and title tags read from the .lrc, plus duration within 3 s
   Pure: callers pass paths and whatever tags they already read; both / and \ work. */

/** Durations further apart than this are a different recording. */
export const DURATION_SLACK = 3;

/**
 * @typedef {object} TrackInfo
 * @property {string} path
 * @property {string} [artist]
 * @property {string} [title]
 * @property {number} [duration]  seconds
 */
/**
 * @typedef {object} LrcCandidate
 * @property {string} path
 * @property {string} [artist]   from [ar:]
 * @property {string} [title]    from [ti:]
 * @property {number} [length]   from [length:], seconds
 */
/** @typedef {{path: string, by: 'basename' | 'folder' | 'tags'}} LrcMatch */

/**
 * Lower case, no accents, no punctuation, no "feat." credits or "(Remastered)" notes, so
 * "Café del Mar (2019 Remaster)" and "cafe del mar" compare equal.
 * @param {string | undefined} s
 * @returns {string}
 */
export function normalize(s) {
  return String(s ?? '')
    .slice(0, 500)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(
      /[([][^)\]]*\b(remaster(ed)?|version|edit|mono|stereo|live|explicit|bonus)\b[^)\]]*[)\]]/g,
      ' ',
    )
    .replace(/\s(feat|ft|featuring)\.?\s.*$/, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * @param {string} p
 * @returns {{dir: string, stem: string, ext: string}}
 */
export function splitPath(p) {
  const s = String(p).replace(/\\/g, '/');
  const cut = s.lastIndexOf('/');
  const dir = cut < 0 ? '' : s.slice(0, cut);
  const file = s.slice(cut + 1);
  const dot = file.lastIndexOf('.');
  return dot > 0
    ? { dir, stem: file.slice(0, dot), ext: file.slice(dot + 1).toLowerCase() }
    : { dir, stem: file, ext: '' };
}

/* Windows paths compare without case; on Linux two names differing only in case are rare
   enough in music folders that one rule for both is the safer user experience. */
const fold = (/** @type {string} */ s) => s.toLowerCase();

/**
 * Index a set of .lrc files once (for example a whole LRCGET folder), then match many
 * tracks quickly.
 * @param {LrcCandidate[]} candidates
 * @param {{lyricsDirs?: string[]}} [opts]  folders where "Artist - Title.lrc" names count
 * @returns {{match: (track: TrackInfo) => LrcMatch | null}}
 */
export function createLrcIndex(candidates, opts = {}) {
  const lyricsDirs = new Set(
    (opts.lyricsDirs ?? []).map((d) => fold(String(d).replace(/\\/g, '/').replace(/\/+$/, ''))),
  );
  /** @type {Map<string, LrcCandidate>} */
  const byPath = new Map();
  /** @type {Map<string, LrcCandidate[]>} */
  const byName = new Map();
  /** @type {Map<string, LrcCandidate[]>} */
  const byTags = new Map();
  const push = (
    /** @type {Map<string, LrcCandidate[]>} */ m,
    /** @type {string} */ k,
    /** @type {LrcCandidate} */ c,
  ) => {
    const list = m.get(k);
    if (list) list.push(c);
    else m.set(k, [c]);
  };

  for (const c of candidates) {
    const { dir, stem, ext } = splitPath(c.path);
    if (ext !== 'lrc') continue;
    byPath.set(fold(`${dir}/${stem}`), c);
    if (lyricsDirs.has(fold(dir))) {
      const dash = stem.indexOf(' - ');
      if (dash > 0) push(byName, key(stem.slice(0, dash), stem.slice(dash + 3)), c);
    }
    if (c.artist && c.title) push(byTags, key(c.artist, c.title), c);
  }

  return {
    match(track) {
      const { dir, stem } = splitPath(track.path);
      const same = byPath.get(fold(`${dir}/${stem}`));
      if (same) return { path: same.path, by: 'basename' };
      if (!track.title) return null;
      const k = key(track.artist ?? '', track.title);
      const named = (byName.get(k) ?? []).find((c) => durationOk(track, c, true));
      if (named) return { path: named.path, by: 'folder' };
      const tagged = (byTags.get(k) ?? []).find((c) => durationOk(track, c, false));
      if (tagged) return { path: tagged.path, by: 'tags' };
      return null;
    },
  };
}

/**
 * One track against a list of candidates.
 * @param {TrackInfo} track
 * @param {LrcCandidate[]} candidates
 * @param {{lyricsDirs?: string[]}} [opts]
 * @returns {LrcMatch | null}
 */
export const matchLrc = (track, candidates, opts) => createLrcIndex(candidates, opts).match(track);

/** @param {string} artist @param {string} title */
const key = (artist, title) => `${normalize(artist)}\u0000${normalize(title)}`;

/**
 * A folder name is a strong hint, so an unknown length is fine there; a tag match alone
 * needs both durations to agree.
 * @param {TrackInfo} t
 * @param {LrcCandidate} c
 * @param {boolean} allowUnknown
 */
function durationOk(t, c, allowUnknown) {
  if (t.duration === undefined || c.length === undefined) return allowUnknown;
  return Math.abs(t.duration - c.length) <= DURATION_SLACK;
}
