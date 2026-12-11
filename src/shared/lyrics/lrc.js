/* LRC reader: line LRC, enhanced word tags, metadata, [offset:], and the app's own [tr:]
   translation lines and v1:/v2: singer prefixes. Plain text without timestamps becomes an
   unsynced doc. One pass per line and no backtracking patterns, so hostile files stay
   linear; problems are reported, never thrown. */
import { parseStamp, parseDuration } from './time.js';
import { MAX_LINES, cleanText, lineText, problems, splitLines, stanzas } from './text.js';

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */
/** @typedef {import('../../contracts/lyrics.js').LyricLine} LyricLine */
/** @typedef {import('../../contracts/lyrics.js').LyricWord} LyricWord */
/** @typedef {import('../../contracts/lyrics.js').LyricMeta} LyricMeta */

const META_KEYS = /** @type {const} */ ({
  ar: 'artist',
  ti: 'title',
  al: 'album',
  la: 'lang',
  source: 'source',
});
const TAG = /^\[([A-Za-z#][A-Za-z0-9_#-]{0,15}):/;
const VOICE = /^(v\d{1,2}):\s?/;
const WORD = /<(\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?)>/g;

/**
 * @param {string} text
 * @returns {LyricDoc}
 */
export const parseLrc = (text) => parseLrcDetailed(text).doc;

/**
 * Parse and also report what was wrong with the input (for the review screen and tests).
 * @param {string} text
 * @returns {{doc: LyricDoc, problems: string[]}}
 */
export function parseLrcDetailed(text) {
  const p = problems();
  /** @type {LyricMeta} */
  const meta = {};
  /** @type {number | undefined} */
  let offset;
  /** @type {LyricLine[]} */
  const timed = [];
  /** @type {LyricLine[]} */
  const untimed = [];
  /** @type {LyricLine[]} lines the next [tr:] belongs to */
  let last = [];
  let lastMs = -1;
  let full = false;

  const lines = splitLines(text);
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n];
    const at = `line ${n + 1}`;
    /* timestamps first: [00:12.00][00:45.00]text */
    /** @type {number[]} */
    const stamps = [];
    let i = 0;
    while (raw[i] === ' ') i++;
    while (raw[i] === '[') {
      const close = raw.indexOf(']', i);
      if (close < 0 || close - i > 12) break;
      const ms = parseStamp(raw.slice(i + 1, close));
      if (ms === null) break;
      stamps.push(ms);
      i = close + 1;
    }
    const rest = raw.slice(i);

    if (!stamps.length) {
      const tag = TAG.exec(rest.trimStart());
      if (tag) {
        const body = rest.trimStart();
        const end = body.lastIndexOf(']');
        if (end < 0) {
          p.add(`${at}: tag not closed`);
          continue;
        }
        const value = cleanText(body.slice(tag[0].length, end)).trim();
        const key = tag[1].toLowerCase();
        if (key === 'tr') {
          if (!last.length) p.add(`${at}: translation without a line`);
          for (const l of last) l.tr = value.slice(0, 1000);
        } else if (key === 'offset') {
          if (/^[+-]?\d{1,7}$/.test(value)) offset = Number(value) / 1000;
          else p.add(`${at}: bad offset`);
        } else if (key === 'length') {
          const d = parseDuration(value);
          if (d === null) p.add(`${at}: bad length`);
          else meta.length = d;
        } else if (Object.hasOwn(META_KEYS, key)) {
          meta[META_KEYS[/** @type {keyof typeof META_KEYS} */ (key)]] = value;
        } else {
          (meta.other ??= {})[tag[1]] = value;
        }
        continue;
      }
      if (/^\s*\[\d[^\]]{0,11}\]/.test(raw)) p.add(`${at}: bad timestamp`);
      if (full) continue;
      if (untimed.length >= MAX_LINES) {
        if (!timed.length) p.add(`too many lines, kept ${MAX_LINES}`);
        full = true;
        continue;
      }
      const line = makeLine(-1, rest, p.add, at);
      untimed.push(line);
      last = line.text ? [line] : [];
      continue;
    }

    if (stamps[0] < lastMs) p.add(`${at}: out of order`);
    for (const ms of stamps) if (ms > lastMs) lastMs = ms;
    last = [];
    for (const ms of stamps) {
      if (timed.length >= MAX_LINES) {
        if (!full) p.add(`too many lines, kept ${MAX_LINES}`);
        full = true;
        break;
      }
      const line = makeLine(ms / 1000, rest, p.add, at);
      timed.push(line);
      last.push(line);
    }
  }

  /** @type {LyricDoc} */
  const doc = timed.length
    ? { kind: 'synced', lines: stableSort(timed), meta }
    : { kind: 'unsynced', lines: untimedStanzas(untimed), meta };
  if (timed.length && untimed.some((l) => l.text)) p.add('lines without a timestamp ignored');
  if (offset !== undefined) doc.offset = offset;
  return { doc, problems: p.list };
}

/**
 * Plain text, never interpreted: brackets and tags stay as written (embedded USLT, LYRICS).
 * @param {string} text
 * @returns {LyricDoc}
 */
export function parsePlain(text) {
  const p = problems();
  const lines = splitLines(text)
    .slice(0, MAX_LINES)
    .map((l) => lineText(l, p.add));
  return { kind: 'unsynced', lines: stanzas(lines).map((t) => ({ t: -1, text: t })), meta: {} };
}

/**
 * @param {number} t
 * @param {string} rest   text after the timestamps
 * @param {(m: string) => void} add
 * @param {string} at
 * @returns {LyricLine}
 */
function makeLine(t, rest, add, at) {
  let body = rest.trim();
  /** @type {LyricLine} */
  const line = { t, text: '' };
  const v = VOICE.exec(body);
  if (v) {
    line.voice = v[1];
    body = body.slice(v[0].length);
  }
  if (t >= 0 && body.includes('<')) {
    const words = parseWords(body, t, line);
    if (words) {
      line.words = words;
      line.text = lineText(
        words
          .map((w) => w.text)
          .join('')
          .replace(/\s+/g, ' '),
        (m) => add(`${at}: ${m}`),
      );
      return line;
    }
  }
  line.text = lineText(body, (m) => add(`${at}: ${m}`));
  return line;
}

/**
 * Enhanced LRC: "<00:12.00>Hello <00:12.50>world <00:13.10>". A closing tag with no text
 * marks the end of the last word.
 * @param {string} body
 * @param {number} t
 * @param {LyricLine} line
 * @returns {LyricWord[] | null}
 */
function parseWords(body, t, line) {
  /** @type {LyricWord[]} */
  const words = [];
  let pos = 0;
  /** @type {number | null} */
  let cur = null;
  for (const m of body.matchAll(WORD)) {
    const ms = parseStamp(m[1]);
    if (ms === null) continue;
    const seg = cleanText(body.slice(pos, m.index)).slice(0, 1000);
    if (cur !== null) words.push({ t: cur / 1000, text: seg });
    else if (seg.trim()) words.push({ t, text: seg });
    cur = ms;
    pos = m.index + m[0].length;
    if (words.length > 500) break;
  }
  if (cur === null) return null;
  const tail = cleanText(body.slice(pos)).slice(0, 1000);
  if (tail.trim()) words.push({ t: cur / 1000, text: tail });
  else line.end = cur / 1000;
  return words;
}

/**
 * @param {LyricLine[]} lines
 * @returns {LyricLine[]}
 */
function stableSort(lines) {
  return lines
    .map((l, i) => ({ l, i }))
    .sort((a, b) => a.l.t - b.l.t || a.i - b.i)
    .map((x) => x.l);
}

/**
 * @param {LyricLine[]} lines
 * @returns {LyricLine[]}
 */
function untimedStanzas(lines) {
  /** @type {LyricLine[]} */
  const out = [];
  for (const l of lines) {
    const blank = !l.text && !l.voice;
    if (blank && (!out.length || !out[out.length - 1].text)) continue;
    out.push(l);
  }
  while (out.length && !out[out.length - 1].text) out.pop();
  return out;
}
