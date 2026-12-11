/* Checks one AI reply entry: what it claims against what it holds, timestamps against the
   song's duration, and the source as a plain web address. */
import { parseLrcDetailed } from './lrc.js';

/** @typedef {import('./reply.js').RawEntry} RawEntry */
/** @typedef {import('./reply.js').SongResult} SongResult */
/** @typedef {import('./reply.js').SongStatus} SongStatus */
/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */

const STATUSES = new Set(['synced', 'unsynced', 'instrumental', 'notfound', 'found']);

/**
 * @param {RawEntry} e
 * @param {number | undefined} duration  seconds, from the manifest
 * @returns {SongResult}
 */
export function checkEntry(e, duration) {
  /** @type {string[]} */
  const problems = [];
  const claimed = e.status.replace(/[^a-z]/g, '');
  if (!STATUSES.has(claimed))
    problems.push(e.status ? `unknown status "${e.status.slice(0, 30)}"` : 'status missing');
  if (!e.closed) problems.push('entry not finished (reply cut off?)');

  const source = readSource(e.source, problems);
  /** @type {SongStatus} */
  let status = 'notfound';
  /** @type {LyricDoc | null} */
  let doc = null;
  const hasBody = e.body.some((l) => l.trim());

  if (claimed === 'notfound' || claimed === 'instrumental' || claimed === 'found') {
    status = claimed;
    if (hasBody)
      problems.push(
        claimed === 'found'
          ? 'lyrics given where only a source was asked'
          : `lyrics given for ${claimed}`,
      );
    if (claimed === 'found' && !source) {
      status = 'notfound';
      problems.push('found but no source');
    }
  } else if (hasBody) {
    const parsed = parseLrcDetailed(e.body.join('\n'));
    doc = parsed.doc;
    for (const p of parsed.problems) problems.push(p);
    if (!doc.lines.some((l) => l.text)) {
      doc = null;
      problems.push('no lyrics in the entry');
    } else {
      status = doc.kind;
      if (claimed === 'synced' && doc.kind === 'unsynced')
        problems.push('no timestamps, kept as unsynced');
      if (doc.kind === 'synced') checkTimes(doc, duration, problems);
    }
  } else if (claimed) problems.push('no lyrics in the entry');

  if (doc && source) doc.meta.source = source;
  return { id: e.id, status, source, doc, problems, ok: problems.length === 0 };
}

/**
 * @param {LyricDoc} doc
 * @param {number | undefined} duration
 * @param {string[]} problems
 */
function checkTimes(doc, duration, problems) {
  if (!(typeof duration === 'number' && duration > 0)) return;
  const shift = doc.offset ?? 0;
  let late = 0;
  for (const l of doc.lines) {
    const end = Math.max(l.t, l.end ?? 0, ...(l.words ?? []).map((w) => w.t)) - shift;
    if (end >= duration) late++;
  }
  if (late) problems.push(`${late} timestamp${late > 1 ? 's' : ''} past the end of the song`);
}

/**
 * Keep only a plain http(s) address. Markdown links and angle brackets are unwrapped.
 * @param {string} raw
 * @param {string[]} problems
 * @returns {string | null}
 */
function readSource(raw, problems) {
  let s = raw.trim();
  if (!s || /^(none|n\/a|-)$/i.test(s)) return null;
  const md = /\]\(([^)\s]+)\)/.exec(s);
  if (md) s = md[1];
  s = s.replace(/^<|>$/g, '');
  if (s.length <= 2048 && /^https?:\/\/[^\s<>"'`]+$/i.test(s)) return s;
  problems.push('source is not a web address');
  return null;
}
