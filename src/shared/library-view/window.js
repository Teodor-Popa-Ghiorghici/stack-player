/* Virtual list and grid geometry: which rows exist for a scroll position. Pure, so the
   math that keeps 100,000 rows cheap is tested without a DOM. */

/**
 * Rows [start, end) to build for this scroll position, with overscan on both sides.
 * @param {{scrollTop: number, viewport: number, rowHeight: number, total: number, overscan?: number}} o
 * @returns {{start: number, end: number}}
 */
export function visibleRange(o) {
  const h = Math.max(1, o.rowHeight);
  const over = o.overscan ?? 6;
  const first = Math.floor(Math.max(0, o.scrollTop) / h);
  const count = Math.ceil(Math.max(0, o.viewport) / h) + 1;
  const start = Math.max(0, Math.min(o.total, first - over));
  const end = Math.max(start, Math.min(o.total, first + count + over));
  return { start, end };
}

/**
 * Columns of a tile grid: as many tiles of at least minTile as fit, stretched to fill.
 * @param {{width: number, minTile: number, gap: number}} o
 * @returns {{cols: number, tile: number}}
 */
export function gridColumns(o) {
  const cols = Math.max(1, Math.floor((o.width + o.gap) / (o.minTile + o.gap)));
  return { cols, tile: Math.max(1, Math.floor((o.width - o.gap * (cols - 1)) / cols)) };
}

/**
 * The scrollTop that brings row `row` into view, or null when it is already visible.
 * @param {{row: number, rowHeight: number, scrollTop: number, viewport: number}} o
 */
export function scrollToShow(o) {
  const top = o.row * o.rowHeight;
  if (top < o.scrollTop) return top;
  if (top + o.rowHeight > o.scrollTop + o.viewport) return top + o.rowHeight - o.viewport;
  return null;
}

/**
 * The next index after a key in a list (cols 1) or a grid, clamped to [0, total).
 * @param {{index: number, key: string, cols: number, total: number, page: number}} o
 * @returns {number} the new index, or -1 when there is nothing to move to
 */
export function navigate(o) {
  if (o.total <= 0) return -1;
  const i = o.index < 0 ? -1 : o.index;
  const step = /** @type {Record<string, number>} */ ({
    ArrowDown: o.cols,
    ArrowUp: -o.cols,
    ArrowRight: o.cols > 1 ? 1 : 0,
    ArrowLeft: o.cols > 1 ? -1 : 0,
    PageDown: Math.max(1, o.page) * o.cols,
    PageUp: -Math.max(1, o.page) * o.cols,
  })[o.key];
  if (o.key === 'Home') return 0;
  if (o.key === 'End') return o.total - 1;
  if (step === undefined) return i;
  if (i < 0) return 0;
  return Math.max(0, Math.min(o.total - 1, i + step));
}
