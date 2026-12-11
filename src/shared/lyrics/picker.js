/* Line picker: what the lyrics view shows at one audio position. Pure and O(log n) in the
   number of lines, so the view can call it every frame from the audio clock; seeking,
   pausing and speed changes need nothing special because only the position matters. */

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */
/** @typedef {import('../../contracts/lyrics.js').LyricLine} LyricLine */

/** Silences at least this long show the gap dots instead of a line. */
export const GAP_SECONDS = 5;

/**
 * @typedef {object} Pick
 * @property {number} index     last line whose time has come, -1 before the first
 * @property {boolean} active   that line is lit (false in gaps and on empty break lines)
 * @property {LyricLine | null} line
 * @property {number} progress  0..1 through the active line
 * @property {number[]} words   0..1 per word of the active line (empty without word timing)
 * @property {boolean} gap      no line lit and the silence lasts at least GAP_SECONDS
 * @property {number} gapProgress  0..1 through the gap
 * @property {LyricLine[]} next upcoming lines with text
 * @property {number} changesAt audio position (s) of the next line change; Infinity if none
 */

/** @type {Pick} */
const NONE = Object.freeze({
  index: -1,
  active: false,
  line: null,
  progress: 0,
  words: [],
  gap: false,
  gapProgress: 0,
  next: [],
  changesAt: Infinity,
});

/**
 * @param {LyricDoc} doc
 * @param {number} pos     audio clock position, seconds
 * @param {number} [offset] user offset in seconds, LRC convention: positive shows lyrics sooner
 * @param {{ahead?: number, length?: number}} [opts] ahead: how many next lines (default 2);
 *   length: song length, for the progress of a gap at the end
 * @returns {Pick}
 */
export function pickLine(doc, pos, offset = 0, opts = {}) {
  const lines = doc.lines;
  if (doc.kind !== 'synced' || !lines.length || !Number.isFinite(pos)) return NONE;
  const shift = (doc.offset ?? 0) + (Number.isFinite(offset) ? offset : 0);
  /* lyric time; a line is due when at >= its t */
  const at = pos + shift;
  const ahead = opts.ahead ?? 2;
  const songEnd = opts.length ?? doc.meta?.length ?? Infinity;

  const index = upperBound(lines, at) - 1;
  const nextT = index + 1 < lines.length ? lines[index + 1].t : Infinity;
  const base = {
    index,
    next: upcoming(lines, index + 1, ahead),
    changesAt: nextT - shift,
  };

  if (index < 0) {
    const gap = nextT >= GAP_SECONDS;
    return { ...NONE, ...base, gap, gapProgress: gap ? frac(at, 0, nextT) : 0 };
  }

  const line = lines[index];
  const stop = Math.min(nextT, songEnd);
  if (!line.text) {
    const gap = stop - line.t >= GAP_SECONDS;
    return { ...NONE, ...base, line, gap, gapProgress: gap ? frac(at, line.t, stop) : 0 };
  }
  /* a known word end followed by a long silence ends the line early */
  if (line.end !== undefined && at >= line.end && stop - line.end >= GAP_SECONDS) {
    return { ...NONE, ...base, line, gap: true, gapProgress: frac(at, line.end, stop) };
  }

  const lineEnd = line.end ?? (Number.isFinite(stop) ? stop : line.t + GAP_SECONDS);
  return {
    ...base,
    active: true,
    line,
    progress: frac(at, line.t, lineEnd),
    words: wordProgress(line, at, lineEnd),
    gap: false,
    gapProgress: 0,
  };
}

/**
 * Index of the first line whose t is after `at` (binary search).
 * @param {LyricLine[]} lines
 * @param {number} at
 * @returns {number}
 */
function upperBound(lines, at) {
  let lo = 0;
  let hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].t <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * @param {LyricLine[]} lines
 * @param {number} from
 * @param {number} count
 * @returns {LyricLine[]}
 */
function upcoming(lines, from, count) {
  /** @type {LyricLine[]} */
  const out = [];
  /* bounded scan: a run of empty break lines cannot make this linear */
  const limit = Math.min(lines.length, from + count * 8);
  for (let i = from; i < limit && out.length < count; i++) if (lines[i].text) out.push(lines[i]);
  return out;
}

/**
 * @param {LyricLine} line
 * @param {number} at
 * @param {number} lineEnd
 * @returns {number[]}
 */
function wordProgress(line, at, lineEnd) {
  const w = line.words;
  if (!w?.length) return [];
  return w.map((word, i) => frac(at, word.t, i + 1 < w.length ? w[i + 1].t : lineEnd));
}

/**
 * @param {number} at
 * @param {number} from
 * @param {number} to
 * @returns {number}
 */
function frac(at, from, to) {
  if (!(to > from)) return at >= from ? 1 : 0;
  return Math.min(1, Math.max(0, (at - from) / (to - from)));
}
