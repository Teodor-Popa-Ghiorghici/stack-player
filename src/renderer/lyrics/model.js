/* Pure parts of the lyrics panel (no DOM): what main found -> a doc and a state, the
   follow/"Back to now" clock, which lines exist on screen, and the plain-lyrics estimate. */
import { parseLrc, parsePlain } from '../../shared/lyrics/index.js';

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */
/** @typedef {import('../../main/lyrics/find.js').Found} Found */
/** @typedef {'synced' | 'unsynced' | 'loading' | 'none'} LyricsState */

/** Manual scrolling pauses following this long. */
export const RESUME_MS = 4000;

/**
 * The doc to show and its state. The doc's own [offset:] is lifted out into `offset`, so
 * the slider shows one number and saving it writes that number back.
 * @param {Found | null | undefined} found
 * @returns {{state: LyricsState, doc: LyricDoc, offset: number, source: string, file?: string}}
 */
export function toDoc(found) {
  const none = { state: /** @type {LyricsState} */ ('none'), doc: parsePlain(''), offset: 0, source: 'none' };
  if (!found || found.source === 'none') return none;
  /** @type {LyricDoc} */
  let doc;
  if (found.synced) {
    const lines = found.synced
      .filter((l) => Number.isFinite(l.ms))
      .map((l) => ({ t: l.ms / 1000, text: String(l.text ?? '').trim() }))
      .sort((a, b) => a.t - b.t);
    doc = { kind: 'synced', lines, meta: {} };
  } else if (found.lrc !== undefined) doc = parseLrc(found.lrc);
  else doc = parsePlain(found.plain ?? '');
  if (!doc.lines.some((l) => l.text)) return { ...none, source: found.source };
  const offset = (doc.offset ?? 0) + (found.offsetMs ?? 0) / 1000;
  return {
    state: doc.kind === 'synced' ? 'synced' : 'unsynced',
    doc: { ...doc, offset: 0 },
    offset: Math.round(offset * 1000) / 1000,
    source: found.source,
    ...(found.file ? { file: found.file } : {}),
  };
}

/**
 * Auto-follow: off while the listener scrolls, back after RESUME_MS of quiet or on
 * "Back to now". Time is passed in, so tests need no clock.
 */
export function createFollow() {
  let until = 0;
  return {
    /** @param {number} now ms */
    scrolled(now) {
      until = now + RESUME_MS;
    },
    back() {
      until = 0;
    },
    /** @param {number} now */
    on: (now) => now >= until,
    /** ms until following resumes by itself (0 when following) @param {number} now */
    left: (now) => Math.max(0, until - now),
  };
}

/**
 * Which lines get elements: enough to fill the panel around the anchor, which sits one
 * third down. Lines are at least `minLine` px tall, so this always covers the view.
 * @param {number} count  lines in the doc
 * @param {number} anchor line index at the anchor (may be fractional or -1)
 * @param {number} height panel height, px
 * @param {number} [minLine]
 * @returns {{from: number, to: number}} to is exclusive
 */
export function lineWindow(count, anchor, height, minLine = 24) {
  if (count <= 0) return { from: 0, to: 0 };
  const a = Math.max(0, Math.min(count - 1, Math.floor(anchor)));
  const before = Math.ceil(height / 3 / minLine) + 1;
  const after = Math.ceil((height * 2) / 3 / minLine) + 2;
  return { from: Math.max(0, a - before), to: Math.min(count, a + after) };
}

/**
 * Plain lyrics: the line about where the song is, as a fractional index. The first and
 * last 8 % are intro and outro, where nobody sings.
 * @param {number} pos @param {number} length @param {number} count
 */
export function estimateLine(pos, length, count) {
  if (!(length > 0) || count <= 1) return 0;
  const f = (pos / length - 0.08) / 0.84;
  return Math.max(0, Math.min(count - 1, f * (count - 1)));
}

/**
 * Audio position that seeks to a lyric line: the line's time minus the shift that the
 * picker adds, plus a hair so the line is surely lit.
 * @param {LyricDoc} doc @param {number} i @param {number} offset
 */
export function seekTarget(doc, i, offset) {
  const l = doc.lines[i];
  if (!l || doc.kind !== 'synced' || l.t < 0) return null;
  return Math.max(0, l.t - (doc.offset ?? 0) - offset + 0.001);
}

/** The singer layout: true when the doc has more than one voice. @param {LyricDoc} doc */
export const isDuet = (doc) => new Set(doc.lines.map((l) => l.voice).filter(Boolean)).size > 1;

/** @param {number} s */
export const clampOffset = (s) => Math.max(-30, Math.min(30, Math.round(s * 100) / 100));
