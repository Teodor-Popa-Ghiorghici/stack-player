/* A virtualized list or grid: only the lines on screen (plus a little overscan) exist as
   elements, and those are reused as the view scrolls, so 100,000 rows cost what 40 do.
   A line is one row in a list, or `cols` tiles in a grid. */
import { visibleRange, gridColumns, scrollToShow } from '../../shared/library-view/window.js';
import { el } from './dom.js';

/**
 * @typedef {object} VirtualOpts
 * @property {HTMLElement} host        scrolls; the component fills it
 * @property {number} lineHeight       px per line
 * @property {number} [minTile]        grid: smallest tile width; omit for a list
 * @property {number} [gap]
 * @property {() => number} total      items
 * @property {(cell: HTMLElement, i: number) => void} fill   draws item i into a reused cell
 * @property {string} cellClass
 * @property {HTMLElement} [header]    stays above the lines (a table head)
 */

/** @param {VirtualOpts} o */
export function createVirtual(o) {
  const gap = o.gap ?? 0;
  const spacer = el('div', 'lb-spacer');
  const layer = el('div', 'lb-layer');
  spacer.appendChild(layer);
  if (o.header) o.host.appendChild(o.header);
  o.host.appendChild(spacer);
  /** @type {Map<number, HTMLElement>} item index -> cell */
  let cells = new Map();
  /** @type {HTMLElement[]} */
  const spare = [];
  let cols = 1;
  let tile = 0;
  let frame = 0;
  let dirty = true;

  const headH = () => (o.header ? o.header.offsetHeight : 0);
  function layout() {
    const w = o.host.clientWidth;
    if (o.minTile) ({ cols, tile } = gridColumns({ width: Math.max(1, w - gap * 2), minTile: o.minTile, gap }));
    else (cols = 1), (tile = w);
    const lines = Math.ceil(o.total() / cols);
    spacer.style.height = `${lines * o.lineHeight + gap}px`;
  }

  function draw() {
    frame = 0;
    if (dirty) layout();
    const total = o.total();
    const { start, end } = visibleRange({
      scrollTop: o.host.scrollTop - headH(),
      viewport: o.host.clientHeight,
      rowHeight: o.lineHeight,
      total: Math.ceil(total / cols),
      overscan: 4,
    });
    const first = start * cols;
    const last = Math.min(total, end * cols);
    /** @type {Map<number, HTMLElement>} */
    const next = new Map();
    for (const [i, c] of cells) {
      if (i >= first && i < last && !dirty) next.set(i, c);
      else spare.push(c);
    }
    for (let i = first; i < last; i++) {
      let c = next.get(i);
      if (!c) {
        c = spare.pop() || el('div', o.cellClass);
        if (!c.parentNode) layer.appendChild(c);
        c.dataset.i = String(i);
        const line = Math.floor(i / cols);
        const col = i % cols;
        c.style.transform = `translate(${o.minTile ? gap + col * (tile + gap) : 0}px, ${line * o.lineHeight + (o.minTile ? gap : 0)}px)`;
        if (o.minTile) c.style.width = `${tile}px`;
        c.hidden = false;
        o.fill(c, i);
        next.set(i, c);
      }
    }
    for (const c of spare) c.hidden = true;
    cells = next;
    dirty = false;
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };
  const onScroll = () => schedule();
  o.host.addEventListener('scroll', onScroll, { passive: true });
  const ro = new ResizeObserver(() => {
    dirty = true;
    schedule();
  });
  ro.observe(o.host);

  return {
    /** Everything changed (new data, new total): redraw every cell. */
    refresh() {
      dirty = true;
      schedule();
    },
    /** Redraws the cells on screen in place (a selection or the playing row moved). */
    repaint() {
      for (const [i, c] of cells) o.fill(c, i);
    },
    /** @param {number} i */
    show(i) {
      const top = scrollToShow({ row: Math.floor(i / cols), rowHeight: o.lineHeight, scrollTop: Math.max(0, o.host.scrollTop - headH()), viewport: o.host.clientHeight - headH() });
      if (top != null) o.host.scrollTop = top + (top > 0 ? headH() : 0);
    },
    cols: () => cols,
    /** lines that fit on screen, for PageUp/PageDown */
    page: () => Math.max(1, Math.floor(o.host.clientHeight / o.lineHeight) - 1),
    drawNow: draw,
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      o.host.removeEventListener('scroll', onScroll);
      ro.disconnect();
    },
  };
}
