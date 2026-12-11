/* Pure window placement. Geometry is remembered per display (laptop screen vs desk
   monitor), so docking and undocking each bring back their own layout. A display that
   is gone is never used: the window comes back on one that exists. */

/** @typedef {{x: number, y: number, width: number, height: number}} Rect */
/** @typedef {{bounds: Rect, workArea: Rect}} Display */
/** @typedef {Rect & {maximized?: boolean, fullscreen?: boolean}} Placement */
/** @typedef {{v: 2, last?: string, byDisplay: Record<string, Placement>}} WinState */

export const MIN_W = 640;
export const MIN_H = 400;

/** @param {Display} d */
export const displayKey = (d) => `${d.bounds.x},${d.bounds.y},${d.bounds.width}x${d.bounds.height}`;

const num = (/** @type {unknown} */ n) => typeof n === 'number' && Number.isFinite(n);

/** @param {any} p @returns {Placement | null} */
function clean(p) {
  if (!p || !num(p.width) || !num(p.height)) return null;
  return {
    x: num(p.x) ? p.x : NaN,
    y: num(p.y) ? p.y : NaN,
    width: Math.max(MIN_W, p.width),
    height: Math.max(MIN_H, p.height),
    maximized: p.maximized === true,
    fullscreen: p.fullscreen === true,
  };
}

/** Enough of the title bar is on the work area to grab it. @param {Rect} r @param {Rect} b */
export const visibleOn = (r, b) =>
  r.x < b.x + b.width - 40 &&
  r.x + r.width > b.x + 40 &&
  r.y >= b.y - 10 &&
  r.y < b.y + b.height - 40;

/** Reads any stored shape, including B00's {width, height, x, y, fullscreen}. @param {unknown} raw @param {Display[]} displays @returns {WinState} */
export function normalizeState(raw, displays) {
  /** @type {any} */
  const s = raw;
  /** @type {WinState} */
  const out = { v: 2, byDisplay: {} };
  if (!s || typeof s !== 'object') return out;
  if (s.v === 2 && s.byDisplay && typeof s.byDisplay === 'object') {
    for (const [k, p] of Object.entries(s.byDisplay)) {
      const c = clean(p);
      if (c) out.byDisplay[k] = c;
    }
    if (typeof s.last === 'string' && out.byDisplay[s.last]) out.last = s.last;
    return out;
  }
  const c = clean(s);
  if (!c) return out;
  const d = displays.find((d) => visibleOn(c, d.workArea)) || displays[0];
  if (d) {
    out.last = displayKey(d);
    out.byDisplay[out.last] = c;
  }
  return out;
}

/**
 * Where to open the window.
 * @param {WinState} st @param {Display[]} displays @param {Display} primary
 * @returns {Placement}  x/y NaN means "let the OS centre it"
 */
export function pickPlacement(st, displays, primary) {
  const present = new Map(displays.map((d) => [displayKey(d), d]));
  const keys = [st.last, ...Object.keys(st.byDisplay)].filter((k) => k && present.has(k));
  for (const k of /** @type {string[]} */ (keys)) {
    const p = st.byDisplay[k];
    const d = /** @type {Display} */ (present.get(k));
    if (num(p.x) && num(p.y) && visibleOn(p, d.workArea)) return fit(p, d.workArea);
  }
  /* nothing usable: keep the last size, centred on the primary display */
  const any = (st.last && st.byDisplay[st.last]) || Object.values(st.byDisplay)[0];
  const size = any ? fit(any, primary.workArea) : { width: 1280, height: 800 };
  return {
    ...fit({ x: NaN, y: NaN, width: size.width, height: size.height }, primary.workArea),
    maximized: any?.maximized === true,
    fullscreen: any?.fullscreen === true,
  };
}

/** @param {Placement} p @param {Rect} wa @returns {Placement} */
function fit(p, wa) {
  return {
    ...p,
    width: Math.max(MIN_W, Math.min(p.width, wa.width)),
    height: Math.max(MIN_H, Math.min(p.height, wa.height)),
  };
}

/** @param {WinState} st @param {string} key @param {Placement} p @returns {WinState} */
export function remember(st, key, p) {
  return { v: 2, last: key, byDisplay: { ...st.byDisplay, [key]: { ...p } } };
}
