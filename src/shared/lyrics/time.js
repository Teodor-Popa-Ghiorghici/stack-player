/* Timestamps. Everything is counted in whole milliseconds internally so a parse and write
   round trip never drifts; LyricDoc stores seconds as ms / 1000, which Math.round recovers. */

/* [mm:ss.xx], [m:ss.xxx], [mm:ss], [mm:ss:xx]: players disagree, so all are accepted. */
const STAMP = /^(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?$/;

/**
 * Parse the inside of a timestamp tag ("01:23.45") to milliseconds.
 * @param {string} s
 * @returns {number | null}  null when it is not a timestamp
 */
export function parseStamp(s) {
  if (s.length > 10) return null;
  const m = STAMP.exec(s.trim());
  if (!m) return null;
  const sec = Number(m[2]);
  if (sec > 59) return null;
  const frac = m[3] ?? '';
  /* one digit = tenths, two = hundredths, three = thousandths */
  const ms = frac ? Number(frac) * 10 ** (3 - frac.length) : 0;
  return Number(m[1]) * 60000 + sec * 1000 + ms;
}

/**
 * @param {number} sec
 * @returns {number}
 */
export const toMs = (sec) => Math.round(sec * 1000);

/**
 * Format milliseconds as mm:ss.xx, or mm:ss.xxx when hundredths would lose precision.
 * @param {number} ms
 * @returns {string}
 */
export function formatStamp(ms) {
  const v = Math.max(0, Math.round(ms));
  const min = Math.floor(v / 60000);
  const sec = Math.floor((v % 60000) / 1000);
  const rest = v % 1000;
  const frac = rest % 10 === 0 ? String(rest / 10).padStart(2, '0') : String(rest).padStart(3, '0');
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${frac}`;
}

/**
 * A duration written as "03:41.27", "3:41" or plain seconds ("221.27").
 * @param {string} s
 * @returns {number | null} seconds
 */
export function parseDuration(s) {
  const v = s.trim();
  if (/^\d{1,6}(\.\d{1,3})?$/.test(v)) return Number(v);
  const ms = parseStamp(v);
  return ms === null ? null : ms / 1000;
}

/**
 * Manifest duration: always mm:ss.xx (hundredths), as the AI prompt format shows.
 * @param {number} sec
 * @returns {string}
 */
export function formatDuration(sec) {
  const cs = Math.max(0, Math.round(sec * 100));
  const min = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${String(min).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}
