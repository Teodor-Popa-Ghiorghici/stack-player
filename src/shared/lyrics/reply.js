/* Reads a pasted AI reply. The reply is untrusted text: only "=== id:" ... "=== end" entries
   are read, everything around them (chatter, code fences, refusals) is skipped, and nothing
   in it is ever run or used as a pattern. Validation against the manifest is in
   reply-check.js. */
import { splitLines } from './text.js';
import { checkEntry } from './reply-check.js';

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */

/**
 * @typedef {'synced' | 'unsynced' | 'instrumental' | 'notfound' | 'found' | 'missing'} SongStatus
 * found: "where to find" mode, a source page only. missing: the reply did not mention it.
 */
/**
 * @typedef {object} RawEntry
 * @property {string} id
 * @property {string} status   as written, lower case
 * @property {string} source   as written
 * @property {string[]} body   lyric lines
 * @property {boolean} closed  "=== end" was seen
 */
/**
 * @typedef {object} SongResult
 * @property {string} id
 * @property {SongStatus} status  what the entry really holds (may differ from what it claims)
 * @property {string | null} source  a web address, never fetched by the parser
 * @property {LyricDoc | null} doc
 * @property {string[]} problems
 * @property {boolean} ok         no problems: safe to save without a second look
 */
/**
 * @typedef {object} ReplyResult
 * @property {boolean} found      a LYRICPACK block or entries were found
 * @property {SongResult[]} songs one per manifest song, in manifest order
 * @property {SongResult[]} unknown entries whose id is not in the manifest
 * @property {string[]} problems  about the reply as a whole
 * @property {Record<SongStatus | 'problems', number>} counts
 */
/** @typedef {{id: string, duration: number}} ManifestSong */

/** Most entries read from one reply; a batch has 20, several pasted batches stay far below. */
const MAX_ENTRIES = 2000;

const START = /^={3,}\s*id\s*:\s*(.*)$/i;
const END = /^={3,}\s*end\s*$/i;
const HEADER = /^(status|source)\s*:\s*(.*)$/i;
const FENCE = /^(```|~~~)/;
/* markdown decoration around markers and headers: **status:** synced, > === end */
const deco = (/** @type {string} */ s) =>
  s.replace(/^[\s>*_`]+|[\s*_`]+$/g, '').replace(/\*\*/g, '');

/**
 * Find the entries in a reply, tolerating chatter, fences, CRLF and a reply cut short.
 * @param {string} text
 * @returns {{header: boolean, entries: RawEntry[], truncated: boolean}}
 */
export function scanReply(text) {
  /** @type {RawEntry[]} */
  const entries = [];
  /** @type {RawEntry | null} */
  let cur = null;
  let header = false;
  let truncated = false;
  let inBody = false;

  for (const raw of splitLines(text)) {
    const line = deco(raw);
    if (/^LYRICPACK\s+v1\b/i.test(line)) {
      header = true;
      if (cur) cur = null;
      continue;
    }
    const start = START.exec(line);
    if (start) {
      if (entries.length >= MAX_ENTRIES) break;
      cur = { id: start[1].trim().slice(0, 60), status: '', source: '', body: [], closed: false };
      entries.push(cur);
      inBody = false;
      continue;
    }
    if (!cur) continue;
    if (END.test(line)) {
      cur.closed = true;
      cur = null;
      continue;
    }
    /* a closing code fence ends the block even when "=== end" is missing */
    if (FENCE.test(raw.trim())) {
      if (inBody || cur.status) cur = null;
      continue;
    }
    const h = inBody ? null : HEADER.exec(line);
    if (h) {
      const v = h[2].trim().slice(0, 2100);
      if (h[1].toLowerCase() === 'status') cur.status = v.toLowerCase();
      else cur.source = v;
      continue;
    }
    if (!inBody && !raw.trim()) continue;
    inBody = true;
    if (cur.body.length < 20000) cur.body.push(raw);
  }
  const last = entries[entries.length - 1];
  if (last && !last.closed && cur === last) truncated = true;
  return { header, entries, truncated };
}

/**
 * Parse a pasted reply against the manifest of the prompt it answers.
 * @param {string} text
 * @param {ManifestSong[]} songs
 * @returns {ReplyResult}
 */
export function parseReply(text, songs) {
  const { header, entries, truncated } = scanReply(String(text ?? ''));
  /** @type {string[]} */
  const problems = [];
  if (!entries.length)
    problems.push(header ? 'no songs in the LYRICPACK block' : 'no LYRICPACK block found');
  else if (!header) problems.push('LYRICPACK header missing');
  if (truncated) problems.push('reply cut off');

  /** @type {Map<string, ManifestSong>} */
  const known = new Map(songs.map((s) => [s.id, s]));
  /** @type {Map<string, SongResult>} */
  const byId = new Map();
  /** @type {SongResult[]} */
  const unknown = [];
  for (const e of entries) {
    const song = known.get(e.id);
    const result = checkEntry(e, song?.duration);
    if (!song) {
      result.problems.unshift('id not in the manifest');
      result.ok = false;
      if (unknown.length < 100) unknown.push(result);
    } else if (byId.has(e.id)) {
      /* a later entry for the same song wins when the earlier one was cut off or empty */
      const prev = /** @type {SongResult} */ (byId.get(e.id));
      if (!prev.ok && result.ok) byId.set(e.id, result);
      else prev.problems.push('listed twice');
      prev.ok = prev.problems.length === 0;
    } else byId.set(e.id, result);
  }

  const out = songs.map(
    (s) =>
      byId.get(s.id) ?? {
        id: s.id,
        status: /** @type {SongStatus} */ ('missing'),
        source: null,
        doc: null,
        problems: ['not in the reply'],
        ok: false,
      },
  );
  /** @type {Record<SongStatus | 'problems', number>} */
  const counts = {
    synced: 0,
    unsynced: 0,
    instrumental: 0,
    notfound: 0,
    found: 0,
    missing: 0,
    problems: 0,
  };
  for (const r of out) {
    counts[r.status]++;
    if (!r.ok && r.status !== 'missing') counts.problems++;
  }
  return { found: entries.length > 0, songs: out, unknown, problems, counts };
}
