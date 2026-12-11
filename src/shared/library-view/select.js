/* Multi-select over a view's row indices, kept as sorted disjoint ranges [a, b) so that
   Ctrl+A on 100,000 rows is one range, not 100,000 entries. Values are immutable. */

/** @typedef {{ranges: [number, number][], anchor: number}} Selection */

/** @returns {Selection} */
export const empty = () => ({ ranges: [], anchor: -1 });
/** @param {number} n @returns {Selection} */
export const all = (n) => ({ ranges: n > 0 ? [[0, n]] : [], anchor: n > 0 ? 0 : -1 });

/** @param {Selection} s @param {number} i */
export function has(s, i) {
  let lo = 0;
  let hi = s.ranges.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const [a, b] = s.ranges[m];
    if (i < a) hi = m - 1;
    else if (i >= b) lo = m + 1;
    else return true;
  }
  return false;
}

/** @param {Selection} s */
export const count = (s) => s.ranges.reduce((n, [a, b]) => n + b - a, 0);

/** Merges overlapping or touching ranges. @param {[number, number][]} rs @returns {[number, number][]} */
function normal(rs) {
  const sorted = rs.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  /** @type {[number, number][]} */
  const out = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** @param {[number, number][]} rs @param {number} a @param {number} b @returns {[number, number][]} */
function cut(rs, a, b) {
  /** @type {[number, number][]} */
  const out = [];
  for (const [x, y] of rs) {
    if (y <= a || x >= b) out.push([x, y]);
    else {
      if (x < a) out.push([x, a]);
      if (y > b) out.push([b, y]);
    }
  }
  return out;
}

/**
 * A click (or a keyboard move) on row i: plain picks only i, Ctrl toggles i, Shift
 * extends from the anchor (Ctrl+Shift adds the span to what is picked).
 * @param {Selection} s @param {number} i @param {{ctrl?: boolean, shift?: boolean}} [mods]
 * @returns {Selection}
 */
export function click(s, i, mods = {}) {
  if (mods.shift && s.anchor >= 0) {
    const a = Math.min(s.anchor, i);
    const b = Math.max(s.anchor, i) + 1;
    return { ranges: normal([...(mods.ctrl ? s.ranges : []), [a, b]]), anchor: s.anchor };
  }
  if (mods.ctrl) {
    const ranges = has(s, i) ? cut(s.ranges, i, i + 1) : normal([...s.ranges, [i, i + 1]]);
    return { ranges, anchor: i };
  }
  return { ranges: [[i, i + 1]], anchor: i };
}

/** Clamps to a view that shrank. @param {Selection} s @param {number} total @returns {Selection} */
export function clamp(s, total) {
  const ranges = normal(s.ranges.map(([a, b]) => /** @type {[number, number]} */ ([a, Math.min(b, total)])));
  return { ranges, anchor: s.anchor < total ? s.anchor : -1 };
}

/** The picked indices in order, at most `limit` of them. @param {Selection} s @param {number} [limit] */
export function indices(s, limit = Infinity) {
  /** @type {number[]} */
  const out = [];
  for (const [a, b] of s.ranges) for (let i = a; i < b && out.length < limit; i++) out.push(i);
  return out;
}
