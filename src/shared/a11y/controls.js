/* The face's controls as a screen reader and the Tab key should meet them (B22). The face
   is a canvas that records where it drew each control every frame (F.hits); this turns that
   list into a stable, ordered set: one entry per control, in the order a person reads the
   rack (transport, shelf, amplifier, analyser, scrubber), whatever order it was drawn in. */

/** @typedef {{k: string, id: any, x: number, y: number, w: number, h: number}} Hit */
/** @typedef {Hit & {key: string, rank: number}} Control */

/* '@rows' stands for the shelf's rows (back, folders, discs), top to bottom */
export const ORDER = [
  'prev', 'play', 'stop', 'next', 'shuffle', 'repeat', 'tray', 'fade', 'auto',
  'search', 'sort', '@rows',
  'eq0', 'eq1', 'eq2', 'eq3', 'eq4', 'eq5', 'eq6', 'eq7',
  'pre', 'vol', 'bal', 'width', 'speed', 'room',
  'eqon', 'loud', 'bass', 'mono', 'tex', 'scan',
  'style', 'roomsel', 'ab', 'scrub',
];
const RANK = new Map(ORDER.map((id, i) => [id, i]));
const ROWS = new Set(['back', 'dir', 'row']);

/** A control's identity across frames. @param {Hit} h */
export const keyOf = (h) => `${h.k}:${h.id}`;

/** @param {Hit} h */
function rankOf(h) {
  if (ROWS.has(h.k)) return /** @type {number} */ (RANK.get('@rows')) + h.y / 10000;
  const r = RANK.get(String(h.id));
  /* a control this table does not know yet goes last, in reading order */
  return r != null ? r : ORDER.length + h.y + h.x / 10000;
}

/**
 * The controls drawn this frame, one per key (the first drawn wins), in Tab order.
 * @param {Hit[]} hits @returns {Control[]}
 */
export function controlsOf(hits) {
  /** @type {Map<string, Control>} */
  const seen = new Map();
  for (const h of hits) {
    const key = keyOf(h);
    if (!seen.has(key)) seen.set(key, { ...h, key, rank: rankOf(h) });
  }
  return [...seen.values()].sort((a, b) => a.rank - b.rank);
}

/** A cheap fingerprint of the set (keys and places), so the DOM is touched only on change. @param {Control[]} cs */
export const signature = (cs) => cs.map((c) => `${c.key}@${c.x},${c.y},${c.w},${c.h}`).join('|');

/**
 * The value a slider takes for a key, or null when the key is not a slider key.
 * PageUp/PageDown move a tenth of the range, Home/End to the ends.
 * @param {string} key  KeyboardEvent.key
 * @param {{value: number, min: number, max: number, step: number}} s
 * @returns {number | null}
 */
export function sliderKey(key, s) {
  const big = Math.max(s.step, (s.max - s.min) / 10);
  /** @type {Record<string, number>} */
  const by = { ArrowUp: s.step, ArrowRight: s.step, ArrowDown: -s.step, ArrowLeft: -s.step, PageUp: big, PageDown: -big };
  let v;
  if (key === 'Home') v = s.min;
  else if (key === 'End') v = s.max;
  else if (key in by) v = s.value + by[key];
  else return null;
  v = Math.max(s.min, Math.min(s.max, v));
  return Math.round(v / s.step) * s.step;
}
