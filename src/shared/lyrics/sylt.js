/* ID3v2 SYLT (synchronised lyrics) frame body to LyricDoc. The tag reader hands over the
   frame body bytes after the 10-byte frame header. Layout: encoding (1), language (3),
   timestamp format (1: MPEG frames, 2: ms), content type (1), descriptor (terminated),
   then repeated [text (terminated), time (4 bytes, big-endian)]. */
import { MAX_LINES, MAX_LINE_CHARS, cleanText, lineText } from './text.js';

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */
/** @typedef {import('../../contracts/lyrics.js').LyricLine} LyricLine */

/**
 * @param {Uint8Array} bytes  frame body
 * @param {{framesPerSecond?: number}} [opts]  needed only for MPEG-frame timestamps
 * @returns {{doc: LyricDoc | null, problems: string[]}}
 */
export function parseSylt(bytes, opts = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 7)
    return { doc: null, problems: ['frame too short'] };
  const enc = bytes[0];
  if (enc > 3) return { doc: null, problems: ['unknown text encoding'] };
  const lang = latin1(bytes, 1, 4).trim();
  const format = bytes[4];
  /** @type {string[]} */
  const problems = [];
  let perSecond = 1000;
  if (format === 1) {
    if (!(Number.isFinite(opts.framesPerSecond) && Number(opts.framesPerSecond) > 0))
      return { doc: null, problems: ['MPEG frame timestamps need a frame rate'] };
    perSecond = Number(opts.framesPerSecond);
  } else if (format !== 2) return { doc: null, problems: ['unknown timestamp format'] };

  let pos = 6;
  const desc = readString(bytes, pos, enc);
  pos = desc.next;

  /** @type {{t: number, text: string}[]} */
  const items = [];
  while (pos < bytes.length && items.length < MAX_LINES * 4) {
    const s = readString(bytes, pos, enc);
    if (s.next + 4 > bytes.length) {
      problems.push('frame cut off');
      break;
    }
    const v = s.next;
    const time =
      ((bytes[v] << 24) >>> 0) + (bytes[v + 1] << 16) + (bytes[v + 2] << 8) + bytes[v + 3];
    items.push({ t: time / perSecond, text: s.text });
    pos = v + 4;
  }

  const lines = toLines(items);
  /** @type {LyricDoc} */
  const doc = { kind: 'synced', lines, meta: lang && lang !== 'XXX' ? { lang } : {} };
  if (!lines.length) return { doc: null, problems: [...problems, 'no lyrics'] };
  for (let i = 1; i < lines.length; i++)
    if (lines[i].t < lines[i - 1].t) {
      problems.push('timestamps out of order');
      lines.sort((a, b) => a.t - b.t);
      break;
    }
  return { doc, problems };
}

/**
 * Writers disagree: some store one entry per line, others one per syllable with a
 * newline at the start of each new line. Newlines, when present, decide.
 * @param {{t: number, text: string}[]} items
 * @returns {LyricLine[]}
 */
function toLines(items) {
  const marked = items.some((x, i) => i > 0 && /^[\r\n]/.test(x.text));
  /** @type {LyricLine[]} */
  const lines = [];
  if (!marked) {
    for (const x of items) lines.push({ t: x.t, text: lineText(x.text) });
    return lines.slice(0, MAX_LINES);
  }
  /** @type {{t: number, text: string}[]} */
  let group = [];
  const flush = () => {
    if (!group.length) return;
    const words = group.map((g) => ({ t: g.t, text: cleanText(g.text).slice(0, MAX_LINE_CHARS) }));
    const text = lineText(
      words
        .map((w) => w.text)
        .join('')
        .replace(/\s+/g, ' '),
    );
    /** @type {LyricLine} */
    const line = { t: group[0].t, text };
    if (words.length > 1) line.words = words;
    lines.push(line);
    group = [];
  };
  for (const x of items) {
    if (/^[\r\n]/.test(x.text) && lines.length < MAX_LINES) flush();
    group.push(x);
  }
  flush();
  return lines.slice(0, MAX_LINES);
}

/**
 * @param {Uint8Array} b
 * @param {number} pos
 * @param {number} enc  0 latin-1, 1 UTF-16 with BOM, 2 UTF-16BE, 3 UTF-8
 * @returns {{text: string, next: number}}
 */
function readString(b, pos, enc) {
  if (enc === 0 || enc === 3) {
    let end = pos;
    while (end < b.length && b[end] !== 0) end++;
    const text =
      enc === 0 ? latin1(b, pos, end) : new TextDecoder('utf-8').decode(b.subarray(pos, end));
    return { text, next: Math.min(b.length, end + 1) };
  }
  let end = pos;
  while (end + 1 < b.length && (b[end] !== 0 || b[end + 1] !== 0)) end += 2;
  let le = enc === 1;
  let start = pos;
  if (enc === 1 && end - start >= 2) {
    if (b[start] === 0xfe && b[start + 1] === 0xff) le = false;
    if (
      (b[start] === 0xff && b[start + 1] === 0xfe) ||
      (b[start] === 0xfe && b[start + 1] === 0xff)
    )
      start += 2;
  }
  return { text: utf16(b, start, end, le), next: Math.min(b.length, end + 2) };
}

/** @param {Uint8Array} b @param {number} from @param {number} to */
function latin1(b, from, to) {
  let s = '';
  for (let i = from; i < to; i++) s += String.fromCharCode(b[i]);
  return s;
}

/** @param {Uint8Array} b @param {number} from @param {number} to @param {boolean} le */
function utf16(b, from, to, le) {
  /** @type {number[]} */
  const units = [];
  for (let i = from; i < to && i + 1 < b.length; i += 2)
    units.push(le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
  let s = '';
  for (let i = 0; i < units.length; i += 4096)
    s += String.fromCharCode(...units.slice(i, i + 4096));
  return s;
}
