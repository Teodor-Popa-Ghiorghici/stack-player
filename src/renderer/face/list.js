/* The shelf on the face: what the list is showing, its folders, and how it is drawn
   (the gift's apps/hifi/index.js "what the list is showing right now" and drawList). */
import { HFP } from '../../shared/palette/inks.js';
import { matches, fold } from '../../shared/shelf/shelf.js';

/** @param {any} X  the face's scope (face/index.js) */
export function createList(X) {
  const { g, P, S, hits } = X.F;
  const { R, TXT, MEAS, fitText, scrollOff, bevel, led, button, digit, mmss } = X.prims;
  /* ---- what the list is showing right now -------------------------------
     Two hundred discs will not fit in nine rows, so the panel shows a view
     of the shelf: filtered by the search box, ordered by whichever column
     you asked for, and scrolled. Everything that acts on "a row" acts on
     the real index this view maps back to. */
  function view() {
    const q = S.filter.trim();
    let idx = S.list.map((t, i) => i);
    if (q) idx = idx.filter(i => matches(S.list[i], q));
    else idx = idx.filter(i => (S.list[i].folder || null) === S.folder);
    const by = S.sort, cmp = (a, b, k) => fold(S.list[a][k]).localeCompare(fold(S.list[b][k]));
    if (by === 1) idx.sort((a, b) => cmp(a, b, 'name'));
    else if (by === 2) idx.sort((a, b) => cmp(a, b, 'artist') || cmp(a, b, 'name'));
    else if (by === 3) idx.sort((a, b) => (S.list[a].dur || 0) - (S.list[b].dur || 0));
    return idx;
  }

  /* the folders a shelf shows at its top level: none while searching. Yours first (empty ones too), then the games'. */
  function dirs() {
    if (S.folder || S.filter.trim()) return [];
    const seen = {}, out = [];
    S.userDirs.forEach(d => { seen[d.name] = { name: d.name, tint: d.tint, count: 0, user: true }; out.push(seen[d.name]); });
    S.list.forEach(t => {
      if (!t.folder) return;
      if (!seen[t.folder]) { seen[t.folder] = { name: t.folder, tint: t.folderTint, count: 0 }; out.push(seen[t.folder]); }
      seen[t.folder].count++;
    });
    return out;
  }
  const SORTS = ['shelf', 'title', 'artist', 'length'].map(s => ({ k: 'face:sort.' + s }));
  function drawList(x, y, w, h) {
    bevel(x, y, w, h, P.black, P.case_, P.panelHi);
    const v = view();
    /* the search slot, and what it has narrowed the shelf down to */
    const sy = y + 3;
    bevel(x + 3, sy, w - 42, 11, P.lcd, P.black, P.panelHi);
    X.slot = { x: x + 3, y: sy, w: w - 42, h: 11 };
    if (!S.searching) { const q = S.filter || ''; TXT(q ? fitText(q, w - 52, 7) : { k: 'face:list.search' }, x + 7, sy + 9, q ? P.lcdOn : P.lcdDim, 7, 'left', { x: x + 3, y: sy, w: w - 42, h: 11, max: w - 52 }); }
    hits.push({ k: 'btn', id: 'search', x: x + 3, y: sy, w: w - 42, h: 11 });
    button('sort', x + w - 37, sy, 34, 11, SORTS[S.sort], S.sort > 0);

    const dl = dirs();
    const head = S.filter ? v.length + '/' + S.list.length : S.folder ? S.folder : { k: 'face:list.shelf', p: { n: S.list.length } };
    TXT(head, x + 5, y + 24, P.brushHi, 7);
    /* the right of the head line gets what the left leaves */
    const hw = Math.min(MEAS(head, 7), w / 2), rbox = { x: x + hw + 10, y: y + 16, w: w - hw - 15, h: 10, max: w - hw - 15 };
    if (S.loading) TXT('...' + S.loading, x + w - 5, y + 24, P.amber, 7, 'right');
    else if (S.drag && S.drag.k === 'row') TXT({ k: 'face:list.dragHint' }, x + w - 5, y + 24, P.amber, 7, 'right', rbox);
    else TXT({ k: 'face:list.tabHint' }, x + w - 5, y + 24, P.screw, 7, 'right', rbox);

    /* the rows: [back] or the folders, then the discs */
    const entries = [];
    if (S.folder && !S.filter.trim()) entries.push({ back: true });
    dl.forEach(d => entries.push({ dir: d }));
    v.forEach(n => entries.push({ n: n }));
    const top = y + 28, rows = Math.floor((h - (top - y) - 3) / 11);
    const maxScroll = Math.max(0, entries.length - rows);
    S.scroll = Math.max(0, Math.min(maxScroll, S.scroll));
    /* keep the disc that is playing in sight unless you are scrolling */
    const at = entries.findIndex(e => e.n === S.ix);
    if (at >= 0 && !S.userScrolled) S.scroll = Math.max(0, Math.min(maxScroll, at - Math.floor(rows / 2)));
    const TINT = { green: HFP.green, cyan: HFP.cyan, amber: HFP.amber, white: HFP.white, red: HFP.red };
    for (let i = 0; i < rows && S.scroll + i < entries.length; i++) {
      const e = entries[S.scroll + i], yy = top + i * 11;
      if (e.back) {
        TXT({ k: 'face:list.back' }, x + 5, yy + 8, P.amber, 7, 'left', { x: x + 2, y: yy, w: w - 4, h: 10, max: w - 10 });
        hits.push({ k: 'back', id: 0, x: x + 2, y: yy, w: w - 4, h: 10 });
        continue;
      }
      if (e.dir) {
        R(x + 2, yy, w - 4, 10, P.case_);
        R(x + 5, yy + 2, 8, 6, TINT[e.dir.tint] || P.amber);
        R(x + 5, yy + 1, 4, 1, TINT[e.dir.tint] || P.amber);
        TXT(e.dir.name, x + 18, yy + 8, P.white, 7);
        TXT(e.dir.count + '', x + w - 5, yy + 8, P.brush, 7, 'right');
        hits.push({ k: 'dir', id: e.dir.name, x: x + 2, y: yy, w: w - 4, h: 10 });
        continue;
      }
      const n = e.n, t = S.list[n];
      const on = n === S.ix, hot = S.hover === n;
      if (on) R(x + 2, yy, w - 4, 10, P.panel); else if (hot) R(x + 2, yy, w - 4, 10, P.case_);
      TXT((S.folder && !S.filter.trim() ? v.indexOf(n) + 1 : n + 1) + '', x + 4, yy + 8, on ? P.white : P.brush, 7);
      if (t.art) g.drawImage(t.art, x + 19, yy + 1, 8, 8);                                 /* its little picture */
      const nx = x + 30, avail = w - 30 - 29, col = t.missing ? P.red : on ? P.amber : P.brushHi, tw = MEAS(t.name, 7);
      if ((on || hot) && tw > avail) { g.save(); g.beginPath(); g.rect(nx, yy, avail, 10); g.clip(); TXT(t.name, nx - scrollOff(tw, avail), yy + 8, col, 7); g.restore(); }
      else TXT(fitText(t.name, avail, 7), nx, yy + 8, col, 7);
      TXT(t.buf || t.builtin ? mmss(t.dur) : (t.decoding ? '...' : mmss(t.dur)),
          x + w - 5, yy + 8, on ? P.white : P.brush, 7, 'right');
      hits.push({ k: 'row', id: n, x: x + 2, y: yy, w: w - 4, h: 10 });
    }
    /* a thumb, so two hundred discs feel like a shelf and not a hole */
    if (entries.length > rows) {
      const tr = h - (top - y) - 3, th = Math.max(8, tr * rows / entries.length);
      R(x + w - 3, top, 2, tr, P.case_);
      R(x + w - 3, top + (tr - th) * (S.scroll / Math.max(1, maxScroll)), 2, th, P.brush);
    }
    if (!S.list.length) TXT({ k: 'face:list.empty' }, x + w / 2, y + h / 2, P.brush, 7, 'center', { x: x + 2, y: y + h / 2 - 8, w: w - 4, h: 10, max: w - 8 });
    else if (!entries.length) TXT({ k: 'face:list.noMatch' }, x + w / 2, y + h / 2 + 8, P.brush, 7, 'center', { x: x + 2, y: y + h / 2, w: w - 4, h: 10, max: w - 8 });
  }
  return { view, dirs, drawList, SORTS };
}
