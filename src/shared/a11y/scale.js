/* UI scale (B22): the steps a person moves through with Ctrl+= and Ctrl+-, and the
   target-size check (WCAG 2.2, 2.5.8): a target smaller than 24 x 24 CSS px passes only
   if a 24 px circle on its centre touches no other target and no other such circle. */

export const SCALES = [75, 90, 100, 110, 125, 150, 175, 200];
export const MIN = SCALES[0];
export const MAX = SCALES[SCALES.length - 1];

/** @param {number} v */
export const clampScale = (v) => (Number.isFinite(v) ? Math.max(MIN, Math.min(MAX, Math.round(v))) : 100);

/** The next step up (dir 1) or down (-1) from any value. @param {number} cur @param {1 | -1} dir */
export function stepScale(cur, dir) {
  const c = clampScale(cur);
  if (dir > 0) return SCALES.find((s) => s > c) ?? MAX;
  return [...SCALES].reverse().find((s) => s < c) ?? MIN;
}

/** @typedef {{name: string, x: number, y: number, w: number, h: number}} Target */

/** @param {Target} a @param {Target} b */
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Distance from a point to a rectangle (0 inside). @param {number} px @param {number} py @param {Target} r */
function dist(px, py, r) {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w)), dy = Math.max(r.y - py, 0, py - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/**
 * The targets that are too small and not spaced far enough apart.
 * @param {Target[]} targets  in CSS px @param {number} [min] @returns {Target[]}
 */
export function smallTargets(targets, min = 24) {
  const r = min / 2;
  const small = targets.filter((t) => t.w < min - 0.5 || t.h < min - 0.5);
  const centre = (/** @type {Target} */ t) => [t.x + t.w / 2, t.y + t.h / 2];
  return small.filter((t) => {
    const [cx, cy] = centre(t);
    return targets.some((o) => {
      if (o === t || overlaps(o, t) && o.w * o.h > t.w * t.h * 4) return false; /* a target inside a big one (a row in a list) */
      if (dist(cx, cy, o) < r) return true;
      if (!small.includes(o)) return false;
      const [ox, oy] = centre(o);
      return Math.hypot(cx - ox, cy - oy) < min;
    });
  });
}
