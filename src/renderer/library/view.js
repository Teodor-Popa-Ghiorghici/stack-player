/* The main area: one place at a time, paged and virtualized, with its head (back, title,
   actions), a sortable column head for track tables, the selection and the keyboard's row. */
import { createPager } from '../../shared/library-view/pager.js';
import * as sel from '../../shared/library-view/select.js';
import { navigate } from '../../shared/library-view/window.js';
import { createVirtual } from './virtual.js';
import { fillRow, fillTile, template, COLUMNS } from './cells.js';
import { placeFor } from './places.js';
import { el, cmdButton } from './dom.js';

/** @typedef {import('./places.js').Item} Item */
/** @typedef {import('./places.js').Place} Place */

const ROW_H = 28;
/** @param {Item | undefined} it */
const keyOf = (it) =>
  !it ? '' : it.type === 'track' ? `t${it.track.id}` : it.type === 'album' ? `a${it.album.id}` : it.type === 'artist' ? `r${it.artist.id}`
    : it.type === 'facet' ? `f${it.facet.key}` : it.type === 'folder' ? `d${it.folder.path}` : `c${it.disc}`;
const TILE_H = 236;

/**
 * @param {{host: HTMLElement, commands: {run: (id: string, args?: unknown) => unknown}, t: (k: string, p?: any) => string,
 *   deps: Parameters<typeof placeFor>[1], columns: () => string[], cover: import('./cells.js').CellCtx['cover'],
 *   nowId: () => string | null, onChange: () => void}} o
 */
/* B14: how wide a column's heading is, with room for the sort mark. Measured once per
   text: a search keystroke re-renders the table and must not wait on style or layout. */
/** @type {CanvasRenderingContext2D | null} */
let meas = null;
/** @type {Map<string, number>} */
const widths = new Map();
/** @param {HTMLElement} host @param {string} text */
function textWidth(host, text) {
  let w = widths.get(text);
  if (w != null) return w;
  if (!meas) {
    meas = document.createElement('canvas').getContext('2d');
    if (!meas) return 0;
    meas.font = getComputedStyle(host).font;
  }
  w = meas.measureText(`${text} ▲`).width + 6;
  widths.set(text, w);
  return w;
}

export function createView(o) {
  const head = el('div', 'lb-head');
  const scroller = el('div', 'lb-scroll');
  const headingWidth = (/** @type {string} */ c) => textWidth(scroller, o.t(`library:col.${c}`));
  scroller.tabIndex = -1;
  o.host.append(head, scroller);
  /** @type {Place} */
  let place = placeFor('albums', o.deps);
  /** @type {import('../../shared/library-view/pager.js').Pager<Item>} */
  let pager = createPager({ fetch: place.fetch });
  /** @type {ReturnType<typeof createVirtual> | null} */
  let list = null;
  let selection = sel.empty();
  let focus = -1;
  /** @type {string[]} */
  const history = [];

  /** @type {import('./cells.js').CellCtx} */
  const ctx = {
    t: o.t,
    columns: o.columns(),
    cover: o.cover,
    selected: (i) => sel.has(selection, i),
    nowId: null,
    focus: -1,
  };
  const total = () => Math.max(0, pager.total());

  function build() {
    list?.destroy();
    list = null;
    scroller.replaceChildren();
    ctx.columns = place.columns || o.columns();
    /* B16: a page its area draws (the year in review) */
    if (place.render) {
      scroller.classList.remove('grid');
      place.render(scroller);
      buildHead();
      return;
    }
    const grid = place.layout === 'grid';
    /** @type {HTMLElement | undefined} */
    let header;
    if (place.layout === 'table') {
      header = el('div', 'lb-row lb-colhead');
      const s = o.deps.sort();
      for (const c of ctx.columns) {
        const def = COLUMNS[c];
        if (!def) continue;
        const on = place.sortable && def.sort === s.sort;
        const label = `${o.t(`library:col.${c}`)}${on ? (s.desc ? ' ▼' : ' ▲') : ''}`;
        header.appendChild(place.sortable && def.sort ? cmdButton(o.commands, label, 'library.sort', def.sort, on ? 'on' : '') : el('span', null, label));
      }
    }
    scroller.style.setProperty('--cols', template(ctx.columns, headingWidth));
    scroller.classList.toggle('grid', grid);
    list = createVirtual({
      host: scroller,
      header,
      lineHeight: grid ? TILE_H : ROW_H,
      minTile: grid ? 168 : undefined,
      gap: grid ? 14 : 0,
      cellClass: grid ? 'lb-tile' : 'lb-row',
      total,
      fill: (cell, i) => (grid ? fillTile : fillRow)(cell, pager.get(i), i, ctx),
    });
    buildHead();
  }

  async function buildHead() {
    const p = place;
    head.replaceChildren();
    if (p.parent) head.appendChild(cmdButton(o.commands, o.t('library:back'), 'library.back', undefined, 'back'));
    const titles = el('div', 'titles');
    const h = el('h2', null, p.title);
    const sub = el('span', null, p.subtitle || '');
    const count = el('span', 'count', '');
    titles.append(h, sub, count);
    const art = el('div', 'art');
    head.append(art, titles, el('span', 'sp'));
    if (p.query || p.layout === 'table') {
      head.appendChild(cmdButton(o.commands, o.t('library:act.playAll'), 'library.play-all', undefined, 'on'));
      head.appendChild(cmdButton(o.commands, o.t('library:act.shuffle'), 'library.shuffle-all'));
    }
    if (p.id.startsWith('album:')) head.appendChild(cmdButton(o.commands, o.t('library:act.editAlbum'), 'library.edit-album'));
    for (const a of p.actions || []) head.appendChild(cmdButton(o.commands, a.label, a.cmd, a.args));
    pager.ready().then(() => {
      if (p === place && !p.render) count.textContent = o.t('library:count.items', { count: total() });
    });
    const info = await p.info?.();
    if (info && p === place) {
      h.textContent = info.title || o.t('library:unknown');
      if (info.subtitle) sub.textContent = info.subtitle;
      if (info.tracks) {
        head.classList.add('page');
        o.cover(art, info.coverId, `${info.subtitle}|${info.title}`);
      }
    }
  }

  /** @param {string} id @param {{push?: boolean, keep?: boolean}} [opts] */
  function open(id, opts = {}) {
    if (opts.push !== false && place.id !== id) history.push(place.id);
    if (history.length > 50) history.shift();
    place = placeFor(id, o.deps);
    head.classList.remove('page');
    pager = createPager({ fetch: place.fetch });
    pager.onChange(() => list?.refresh());
    selection = sel.empty();
    focus = -1;
    ctx.focus = -1;
    build();
    if (!opts.keep) scroller.scrollTop = 0;
    pager.ready().then(() => list?.refresh());
    o.onChange();
    return pager.ready();
  }

  function repaint() {
    ctx.focus = focus;
    ctx.nowId = o.nowId();
    list?.repaint();
    o.onChange();
  }

  return {
    open,
    place: () => place,
    pager: () => pager,
    total,
    focus: () => focus,
    selection: () => selection,
    /** Back to where this place was opened from, or its parent. */
    back() {
      const to = history.pop() || place.parent;
      if (to) open(to, { push: false });
    },
    /** The data changed under the place: reload its rows, keep scroll and selection. */
    /** @param {string} [to] another place with the same layout (the next search keystroke) */
    reload(to) {
      /* the new rows load beside the old ones and swap in at once: the list keeps its
         height, so the scroll stays where it was */
      const id = to || place.id;
      const from = place.id;
      const fresh = placeFor(id, o.deps);
      const next = createPager({ fetch: fresh.fetch });
      const was = sel.indices(selection, 200).map((i) => /** @type {[number, string]} */ ([i, keyOf(pager.get(i))]));
      if (to && to !== from) selection = sel.empty();
      return next.ready().then(async () => {
        if (place.id !== from) return;
        place = fresh;
        if (to && to !== from) scroller.scrollTop = 0;
        pager = next;
        pager.onChange(() => list?.refresh());
        /* the picks stay only if the same rows are still under them */
        if (was.length) {
          await pager.ensure(was[0][0], was[was.length - 1][0] + 1);
          if (!was.every(([i, k]) => keyOf(pager.get(i)) === k)) selection = sel.empty();
        }
        selection = sel.clamp(selection, total());
        if (focus >= total()) focus = -1;
        list?.refresh();
        o.onChange();
        buildHead();
      });
    },
    rebuild: build,
    repaint,
    /** @param {number} i @param {{ctrl?: boolean, shift?: boolean}} mods */
    click(i, mods) {
      selection = sel.click(selection, i, mods);
      focus = i;
      repaint();
    },
    /** @param {string} key @param {boolean} shift */
    nav(key, shift) {
      const to = navigate({ index: focus, key, cols: list?.cols() || 1, total: total(), page: list?.page() || 10 });
      if (to < 0) return;
      selection = shift ? sel.click(selection, to, { shift: true }) : sel.click(selection, to);
      focus = to;
      list?.show(to);
      repaint();
    },
    selectAll() {
      selection = sel.all(total());
      repaint();
    },
    clear() {
      selection = sel.empty();
      repaint();
    },
    /** The picked rows (at most 5000), loaded range by range. @returns {Promise<Item[]>} */
    async picked() {
      /** @type {Item[]} */
      const out = [];
      for (const [a, b] of selection.ranges) {
        const end = Math.min(b, a + 5000 - out.length);
        if (end <= a) break;
        await pager.ensure(a, end);
        for (let i = a; i < end; i++) {
          const it = pager.get(i);
          if (it) out.push(it);
        }
      }
      return out;
    },
    /** @param {number} i */
    item: (i) => pager.get(i),
    scroller,
    drawNow: () => list?.drawNow(),
  };
}
