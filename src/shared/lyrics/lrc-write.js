/* LRC writer. Output is the canonical form parseLrc reads back to an equal LyricDoc:
   metadata first in a fixed order, then one line per timestamp, then its [tr:] line. */
import { formatStamp, toMs } from './time.js';

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */
/** @typedef {import('../../contracts/lyrics.js').LyricLine} LyricLine */

/* Tag values must stay on their line and inside their brackets for other players. */
const oneLine = (/** @type {string} */ s) => s.replace(/[\r\n]+/g, ' ');

/**
 * @param {LyricDoc} doc
 * @param {{words?: boolean}} [opts]  words: false writes line-level LRC even when word
 *   timing exists (for players that show tags as text)
 * @returns {string}
 */
export function writeLrc(doc, opts = {}) {
  const words = opts.words ?? true;
  /** @type {string[]} */
  const out = [];
  const m = doc.meta ?? {};
  if (m.artist !== undefined) out.push(`[ar:${oneLine(m.artist)}]`);
  if (m.title !== undefined) out.push(`[ti:${oneLine(m.title)}]`);
  if (m.album !== undefined) out.push(`[al:${oneLine(m.album)}]`);
  if (m.lang !== undefined) out.push(`[la:${oneLine(m.lang)}]`);
  if (m.length !== undefined) out.push(`[length:${formatStamp(toMs(m.length))}]`);
  if (doc.offset !== undefined) {
    const ms = toMs(doc.offset);
    out.push(`[offset:${ms > 0 ? '+' : ''}${ms}]`);
  }
  if (m.source !== undefined) out.push(`[source:${oneLine(m.source)}]`);
  for (const [k, v] of Object.entries(m.other ?? {})) out.push(`[${k}:${oneLine(v)}]`);

  const synced = doc.kind === 'synced';
  for (const l of doc.lines) {
    const stamp = synced ? `[${formatStamp(toMs(l.t))}]` : '';
    const voice = l.voice ? `${l.voice}: ` : '';
    out.push(stamp + voice + lineBody(l, synced && words));
    if (l.tr !== undefined) out.push(`[tr:${oneLine(l.tr)}]`);
  }
  return out.join('\n') + '\n';
}

/**
 * Line-level LRC only, for players that do not understand word tags.
 * @param {LyricDoc} doc
 * @returns {string}
 */
export const writeSimpleLrc = (doc) => writeLrc(doc, { words: false });

/**
 * @param {LyricLine} l
 * @param {boolean} words
 * @returns {string}
 */
function lineBody(l, words) {
  if (!words || !l.words?.length) return oneLine(l.text);
  const body = l.words.map((w) => `<${formatStamp(toMs(w.t))}>${oneLine(w.text)}`).join('');
  return l.end !== undefined ? `${body}<${formatStamp(toMs(l.end))}>` : body;
}
