/* Where everything lands (B19): the layout tree laid into a window rectangle. Toolbars
   take their own height (or width, in a row) and the panels share what is left by their
   weights; a tab set gives its strip a fixed height and the rest to the shown tab. The
   result is a flat list the renderer positions absolutely, so a resize is one pass. */
import { BAR_SIZE } from './doc.js';

export const TAB_STRIP = 28;
export const GUTTER = 6;

/**
 * @typedef {{x: number, y: number, w: number, h: number}} Rect
 * @typedef {{kind: 'panel', panel: string, rect: Rect, path: number[]}
 *   | {kind: 'toolbar', bar: string, rect: Rect, path: number[], dir: 'row' | 'col'}
 *   | {kind: 'tabs', rect: Rect, path: number[], tabs: string[], active: number}
 *   | {kind: 'gutter', rect: Rect, path: number[], i: number, dir: 'row' | 'col', span: number}} Placed
 */

/** A short name for a subtree, for its tab: its first panel or toolbar. @param {import('./doc.js').LayoutNode} n @returns {string} */
export function titleOf(n) {
  if (n.k === 'panel') return n.panel;
  if (n.k === 'toolbar') return n.bar;
  return n.kids.length ? titleOf(n.kids[0]) : '';
}

/**
 * @param {import('./doc.js').LayoutDoc} doc
 * @param {Rect} rect
 * @param {{bars?: Record<string, number>}} [o]  measured toolbar sizes, if any
 * @returns {Placed[]}
 */
export function place(doc, rect, o = {}) {
  /** @type {Placed[]} */
  const out = [];
  const barSize = (/** @type {string} */ id) => o.bars?.[id] ?? doc.bars[id]?.size ?? BAR_SIZE;
  /** @param {import('./doc.js').LayoutNode} n @param {Rect} r @param {number[]} path @param {'row' | 'col'} along */
  function lay(n, r, path, along) {
    r = { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(0, Math.round(r.w)), h: Math.max(0, Math.round(r.h)) };
    if (n.k === 'panel') return void out.push({ kind: 'panel', panel: n.panel, rect: r, path });
    if (n.k === 'toolbar') return void out.push({ kind: 'toolbar', bar: n.bar, rect: r, path, dir: along === 'col' ? 'row' : 'col' });
    if (n.k === 'tabs') {
      const active = Math.min(Math.max(0, n.active), n.kids.length - 1);
      out.push({ kind: 'tabs', rect: { ...r, h: Math.min(TAB_STRIP, r.h) }, path, tabs: n.kids.map(titleOf), active });
      return lay(n.kids[active], { x: r.x, y: r.y + TAB_STRIP, w: r.w, h: r.h - TAB_STRIP }, [...path, active], along);
    }
    const row = n.dir === 'row';
    const total = row ? r.w : r.h;
    const fixed = n.kids.map((c) => (c.k === 'toolbar' ? barSize(c.bar) : 0));
    const free = Math.max(0, total - fixed.reduce((a, b) => a + b, 0));
    const weight = n.kids.reduce((a, c, i) => a + (c.k === 'toolbar' ? 0 : n.sizes[i]), 0) || 1;
    let at = row ? r.x : r.y;
    const ends = [];
    n.kids.forEach((c, i) => {
      const len = c.k === 'toolbar' ? fixed[i] : (free * n.sizes[i]) / weight;
      const start = Math.round(at);
      at += len;
      const end = Math.round(at);
      lay(c, row ? { x: start, y: r.y, w: end - start, h: r.h } : { x: r.x, y: start, w: r.w, h: end - start }, [...path, i], n.dir);
      ends.push(end);
    });
    /* a gutter between two neighbours that can both grow: edit mode drags it */
    for (let i = 0; i < n.kids.length - 1; i++) {
      if (n.kids[i].k === 'toolbar' || n.kids[i + 1].k === 'toolbar') continue;
      const e = ends[i] - GUTTER / 2;
      out.push({ kind: 'gutter', path, i, dir: n.dir, span: free,
        rect: row ? { x: e, y: r.y, w: GUTTER, h: r.h } : { x: r.x, y: e, w: r.w, h: GUTTER } });
    }
  }
  lay(doc.root, rect, [], 'col');
  return out;
}
