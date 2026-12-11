/* THE LIBRARY (the gift's apps/hifi/lib_ui.js): the whole shelf, laid out to be looked at, without
   the amplifier and the EQ. Three ways to see it (LIST, GRID, ALBUMS), sources down the side, a
   search that takes Japanese and Korean through the input method, discs picked several at a time,
   and a small player along the bottom. The shelf is read through the library contract
   (shelf_source.js); what wrote to discs and folders went with the vault (docs/handoff/B02.md). */
import { el, row, head, tile, source, mmss } from './lib_rows.js';
import { renderAlbums, albumList } from './lib_albums.js';
import { matches, SORTS, pick, emptyPick, sorted } from './shelf.js';
import { popup } from './lib_menu.js';

const SORT_NAMES = [['shelf', 'SHELF ORDER'], ['name', 'TITLE'], ['artist', 'ARTIST'], ['album', 'ALBUM'], ['year', 'YEAR'], ['dur', 'LENGTH']];

/** @param {HTMLElement} host @param {any} api */
export function createLibrary(host, api) {
  const { S } = api;
  const st = { src: 'all', view: S.view || 'list', sort: 'shelf', desc: false, q: '', pk: emptyPick(), album: /** @type {string | null} */ (null) };
  const root = el('div', 'stl'); root.tabIndex = 0; root.style.display = 'none'; host.appendChild(root);
  /** @type {any} */
  const L = { root, S, api, st, refresh, focus: () => root.focus() };
  let pending = 0, dead = false;
  const top = el('div', 'stl-top'), body = el('div', 'stl-body'), side = el('div', 'stl-side'), main = el('div', 'stl-main'), selbar = el('div', 'stl-sel'), mini = el('div', 'stl-mini');
  body.append(side, main); root.append(top, body, selbar, mini, el('div', 'stl-drop', 'DROP MUSIC'));

  /* ---- what is shown ---- */
  const upNext = () => { const ids = api.upNext().map((/** @type {any} */ t) => t.id); return ids.map((/** @type {string} */ id) => S.list.findIndex((/** @type {any} */ d) => d.id === id)).filter((/** @type {number} */ i) => i >= 0); };
  function inSource() {
    const l = S.list, all = l.map((/** @type {any} */ t, /** @type {number} */ i) => i), s = st.src;
    if (s === 'mine') return all.filter((/** @type {number} */ i) => l[i].imported);
    if (s === 'queue') return upNext();
    if (s.indexOf('dir:') === 0) return all.filter((/** @type {number} */ i) => l[i].folder === s.slice(4));
    return all;
  }
  function visible() {
    let v = inSource().filter((/** @type {number} */ i) => matches(S.list[i], st.q));
    if (st.sort !== 'shelf' && st.src !== 'queue') { const c = /** @type {any} */ (SORTS)[st.sort]; v = v.slice().sort((a, b) => (st.desc ? -1 : 1) * c(S.list[a], S.list[b])); }
    return v;
  }
  const picked = () => sorted(st.pk).filter(i => S.list[i]);

  /* ---- drawing ---- */
  function refresh() { if (dead) return; if (root.style.display === 'none' || pending) return; pending = requestAnimationFrame(() => { pending = 0; render(); }); }
  function buildTop() {
    top.textContent = '';
    const q = /** @type {HTMLInputElement} */ (el('input', 'stl-q')); q.type = 'text'; q.placeholder = 'SEARCH'; q.value = st.q; q.spellcheck = false;
    q.addEventListener('input', () => { st.q = q.value; renderMain(); });
    q.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.isComposing || ev.keyCode === 229) return; if (ev.key === 'Escape') { q.value = ''; st.q = ''; renderMain(); root.focus(); } else if (ev.key === 'Enter') { const v = visible(); if (v.length) api.play(v[0], v); root.focus(); } });
    L.q = q; top.appendChild(q);
    const seg = el('div', 'stl-seg');
    [['list', 'LIST'], ['grid', 'GRID'], ['albums', 'ALBUMS']].forEach(([id, label]) => { const b = el('button', st.view === id ? 'on' : '', label); b.addEventListener('click', () => { st.view = S.view = id; st.album = null; api.persist(); buildTop(); renderMain(); }); seg.appendChild(b); });
    top.appendChild(seg);
    const sel = /** @type {HTMLSelectElement} */ (el('select')); SORT_NAMES.forEach(([k, n]) => sel.appendChild(new Option('SORT: ' + n, k))); sel.value = st.sort;
    sel.addEventListener('change', () => { st.sort = sel.value; buildTop(); renderMain(); });
    const dir = el('button', '', st.desc ? '▼' : '▲'); dir.title = 'REVERSE'; dir.addEventListener('click', () => { st.desc = !st.desc; buildTop(); renderMain(); });
    top.append(sel, dir);
    top.appendChild(el('span', 'sp'));
    const imp = el('button', '', 'IMPORT'); imp.addEventListener('click', () => api.pickFiles());
    top.append(imp);
  }
  function buildSide() {
    side.textContent = '';
    const n = (/** @type {(t: any) => boolean} */ fn) => S.list.filter(fn).length;
    [['all', 'EVERYTHING', S.list.length], ['mine', 'YOUR IMPORTS', n(t => t.imported)], ['queue', 'UP NEXT', upNext().length]].forEach(([id, label, c]) => side.appendChild(source(id, label, c, { on: st.src === id })));
    side.appendChild(el('h4', null, 'FOLDERS'));
    /** @type {Map<string, number>} */
    const dirs = new Map();
    S.list.forEach((/** @type {any} */ t) => { if (t.folder) dirs.set(t.folder, (dirs.get(t.folder) || 0) + 1); });
    dirs.forEach((c, d) => side.appendChild(source('dir:' + d, d, c, { on: st.src === 'dir:' + d })));
  }
  function buildSel() {
    selbar.textContent = '';
    const p = picked(); selbar.style.display = p.length ? 'flex' : 'none'; if (!p.length) return;
    const b = (/** @type {string} */ label, /** @type {(ev: Event) => void} */ run, /** @type {string} */ title) => { const x = el('button', '', label); if (title) x.title = title; x.addEventListener('click', ev => run(ev)); selbar.appendChild(x); return x; };
    selbar.appendChild(el('b', null, p.length + ' PICKED'));
    b('PLAY', () => api.play(p[0], p), '');
    b('NEXT', () => { api.queueAdd(p, true); api.say(p.length + ' PUT NEXT.'); refresh(); }, 'PLAY THESE AFTER THIS ONE');
    b('QUEUE', () => { api.queueAdd(p, false); api.say(p.length + ' ADDED TO UP NEXT.'); refresh(); }, 'PLAY THESE AFTER WHAT IS ALREADY QUEUED');
    selbar.appendChild(el('span', 'sp'));
    b('✕', () => { st.pk = emptyPick(); refresh(); }, 'ESC');
  }

  /** @type {number[]} */
  let order = [];
  /** @type {null | (() => boolean)} */
  let more = null;
  const CHUNK = 240;                                                /* a shelf of thousands is built as it is scrolled to, a screenful at a time */
  /** @param {HTMLElement} host @param {number[]} v @param {(i: number, n: number) => HTMLElement} make */
  function chunked(host, v, make) {
    let n = 0;
    more = () => { const f = document.createDocumentFragment(), to = Math.min(v.length, n + CHUNK); for (; n < to; n++) f.appendChild(make(v[n], n)); host.appendChild(f); return n < v.length; };
    more();
  }
  main.addEventListener('scroll', () => { if (more && main.scrollTop + main.clientHeight > main.scrollHeight - 400 && !more()) more = null; });
  function renderMain() {
    main.textContent = ''; more = null; order = visible();
    const v = order, now = S.list[S.ix];
    if (!S.list.length) {
      const e = el('div', 'stl-empty'); e.appendChild(el('b', null, 'THE SHELF IS EMPTY')); e.appendChild(document.createTextNode('DROP MUSIC FILES ANYWHERE ON THIS WINDOW, OR PRESS IMPORT.'));
      main.appendChild(e); return;
    }
    if (!v.length) { const e = el('div', 'stl-empty'); e.appendChild(el('b', null, st.q ? 'NOTHING MATCHES' : st.src === 'queue' ? 'NOTHING IS WAITING' : 'NOTHING HERE')); e.appendChild(document.createTextNode(st.q ? '"' + st.q + '"' : '')); main.appendChild(e); return; }
    if (st.view === 'albums') { order = renderAlbums(L, main, v, now, { tracksOf: (/** @type {number[]} */ x) => x, render: renderMain }); return; }
    if (st.view === 'grid') {
      const g = el('div', 'stl-tiles'); main.appendChild(g); chunked(g, v, i => tile(api, S.list[i], i, { sel: st.pk.set.has(i), now: S.list[i] === now })); return;
    }
    const h = head([['#', null], ['', null], ['TITLE', 'name'], ['GENRE', null], ['YEAR', 'year'], ['', null], ['TIME', 'dur']], st.sort, st.desc);
    main.appendChild(h);
    const wrap = el('div', 'stl-wrap'); main.appendChild(wrap);
    chunked(wrap, v, (i, k) => row(api, S.list[i], i, k + 1, { sel: st.pk.set.has(i), now: S.list[i] === now }));
  }
  function render() {
    if (dead || root.style.display === 'none') return;
    const scroll = main.scrollTop;
    if (!top.firstChild) buildTop();
    buildSide(); buildSel(); renderMain(); buildMini(true);
    main.scrollTop = scroll;
  }

  /* ---- the player along the bottom ---- */
  /** @type {any} */
  let mi = null;
  /** @param {boolean} force */
  function buildMini(force) {
    if (!mi || force) {
      mini.textContent = '';
      const th = el('span'); th.style.cssText = 'display:block;width:34px;height:34px;flex:none'; const tt = el('div', 'tt'); tt.appendChild(el('b')); tt.appendChild(el('i'));
      const mk = (/** @type {string} */ t, /** @type {() => void} */ run, /** @type {string} */ title) => { const b = el('button', '', t); b.title = title; b.addEventListener('click', run); return b; };
      const bar = el('div', 'bar'); bar.appendChild(el('i')); bar.addEventListener('mousedown', ev => { const r = bar.getBoundingClientRect(); api.seek((ev.clientX - r.left) / r.width * S.dur); });
      const tm = el('span', 'tmv'); const vol = /** @type {HTMLInputElement} */ (el('input', 'vol')); vol.type = 'range'; vol.min = '0'; vol.max = '100'; vol.value = String(Math.round(S.vol * 100)); vol.addEventListener('input', () => api.setVol(+vol.value / 100));
      const sh = mk('SHF', () => { S.shuffle = !S.shuffle; api.persist(); sh.classList.toggle('on', S.shuffle); }, 'SHUFFLE'); sh.classList.toggle('on', S.shuffle);
      const play = mk('▶', () => api.toggle(), 'SPACE');
      mini.append(th, tt, mk('|◄', () => api.skip(-1), 'PREVIOUS'), play, mk('►|', () => api.skip(1), 'NEXT'), sh, bar, tm, vol);
      mi = { th, tt: tt.firstChild, sub: tt.lastChild, bar: bar.firstChild, tm, play, last: '' };
    }
    const t = S.list[S.ix];
    const key = t ? t.name + '|' + t.artist + '|' + S.playing : '';
    if (key !== mi.last || force) {
      mi.last = key; mi.tt.textContent = t ? t.name : 'NO DISC'; mi.sub.textContent = t ? [t.artist, t.album].filter(Boolean).join('  ·  ') : '';
      mi.play.textContent = S.playing ? '||' : '▶';
      mi.th.textContent = ''; if (t) { const im = /** @type {HTMLImageElement} */ (el('img', 'th')); im.style.cssText = 'width:34px;height:34px;object-fit:cover;image-rendering:pixelated'; const u = api.thumb(t, (/** @type {string} */ url) => { im.src = url; }); if (u) im.src = u; mi.th.appendChild(im); }
    }
    mi.bar.style.width = (S.dur ? Math.min(100, S.pos / S.dur * 100) : 0) + '%'; mi.tm.textContent = mmss(S.pos) + ' / ' + mmss(S.dur);
  }
  let lastNow = null;
  function frame() { if (root.style.display === 'none') return; buildMini(false); if (S.list[S.ix] !== lastNow) { lastNow = S.list[S.ix]; refresh(); } }

  /* ---- the mouse ---- */
  const idxOf = (/** @type {any} */ ev) => { const n = ev.target.closest && ev.target.closest('[data-i]'); return n ? +n.dataset.i : -1; };
  main.addEventListener('click', (/** @type {any} */ ev) => {
    const alb = ev.target.closest('.stl-alb'), hd = ev.target.closest('[data-sort]');
    if (hd) { const k = hd.dataset.sort; if (st.sort === k) st.desc = !st.desc; else { st.sort = k; st.desc = false; } buildTop(); renderMain(); return; }
    if (alb) { st.album = alb.dataset.k; renderMain(); main.scrollTop = 0; return; }
    const i = idxOf(ev); if (i < 0) { if (!ev.ctrlKey && !ev.shiftKey && st.pk.set.size) { st.pk = emptyPick(); buildSel(); markSel(); } return; }
    if (ev.target.dataset && ev.target.dataset.play) { api.play(i, order); return; }
    st.pk = pick(st.pk, i, { ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey }, order); buildSel(); markSel(); root.focus();
  });
  main.addEventListener('dblclick', ev => { const i = idxOf(ev); if (i >= 0) api.play(i, order); });
  main.addEventListener('contextmenu', (/** @type {any} */ ev) => {
    ev.preventDefault(); const alb = ev.target.closest('.stl-alb'), i = idxOf(ev);
    if (alb) { const one = albumList(L, order).find((/** @type {any} */ x) => x.key === alb.dataset.k) || null; if (one) st.pk = { set: new Set(one.idx), anchor: one.idx[0] }; buildSel(); markSel(); }
    else if (i >= 0 && !st.pk.set.has(i)) { st.pk = pick(st.pk, i, {}, order); buildSel(); markSel(); }
    const p = picked(); if (!p.length) return;
    popup(L, ev, [{ label: '▶ PLAY', run: () => api.play(p[0], p) }, { label: 'PLAY NEXT', run: () => { api.queueAdd(p, true); refresh(); } }, { label: 'ADD TO UP NEXT', run: () => { api.queueAdd(p, false); refresh(); } }]);
  });
  /* the picked rows and tiles light without the whole list being built again */
  function markSel() { main.querySelectorAll('[data-i]').forEach((/** @type {any} */ n) => n.classList.toggle('sel', st.pk.set.has(+n.dataset.i))); }
  side.addEventListener('click', (/** @type {any} */ ev) => { const s = ev.target.closest('.stl-src'); if (!s || !s.dataset.src) return; st.src = s.dataset.src; st.album = null; st.pk = emptyPick(); render(); });

  /* ---- files dropped from outside ---- */
  const hasFiles = (/** @type {DataTransfer | null} */ d) => !!d && [...d.types].indexOf('Files') >= 0;
  root.addEventListener('dragover', ev => { if (hasFiles(ev.dataTransfer)) { ev.preventDefault(); root.classList.add('over'); } });
  root.addEventListener('dragleave', (/** @type {any} */ ev) => { if (ev.target === root || !root.contains(ev.relatedTarget)) root.classList.remove('over'); });
  root.addEventListener('drop', ev => {
    root.classList.remove('over'); if (!ev.dataTransfer || !hasFiles(ev.dataTransfer)) return;
    ev.preventDefault();
    api.importFiles([...ev.dataTransfer.files]);
  });

  /* ---- the keyboard ---- */
  root.addEventListener('keydown', (/** @type {any} */ ev) => {
    if (ev.target !== root && ev.target.tagName === 'INPUT') return;
    const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
    if (k === 'Tab') { ev.preventDefault(); api.setTab('player'); return; }
    if (k === '/' || (ctrl && (k === 'f' || k === 'F'))) { ev.preventDefault(); L.q.focus(); L.q.select(); return; }
    if (ctrl && (k === 'a' || k === 'A')) { ev.preventDefault(); st.pk = { set: new Set(order), anchor: order[0] }; buildSel(); markSel(); return; }
    if (k === ' ') { ev.preventDefault(); api.toggle(); return; }
    if (k === 'Escape') { if (st.pk.set.size) { st.pk = emptyPick(); buildSel(); markSel(); } else if (st.album) { st.album = null; renderMain(); } return; }
    if (k === 'Enter') { ev.preventDefault(); const p = picked(); if (p.length) api.play(p[0], order); return; }
    if (k === 'ArrowDown' || k === 'ArrowUp' || ((k === 'ArrowLeft' || k === 'ArrowRight') && st.view !== 'list')) {
      ev.preventDefault();
      const step = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1, cur = st.pk.anchor != null ? order.indexOf(st.pk.anchor) : -1, to = Math.max(0, Math.min(order.length - 1, cur + step));
      if (!order.length) return;
      const i = order[cur < 0 ? 0 : to];
      st.pk = pick(st.pk, i, { shift: ev.shiftKey }, order); buildSel(); markSel();
      let n = main.querySelector('[data-i="' + i + '"]');
      while (!n && more) { if (!more()) more = null; n = main.querySelector('[data-i="' + i + '"]'); }
      if (n && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' });
    }
  });
  root.addEventListener('mousedown', (/** @type {any} */ ev) => { if (ev.target.tagName !== 'INPUT' && ev.target.tagName !== 'SELECT') setTimeout(() => root.focus(), 0); });

  /** @param {Record<string, string>} P */
  function setTheme(P) {
    const s = root.style;
    s.setProperty('--a', P.amber); s.setProperty('--a2', P.cyan); s.setProperty('--lcd', P.lcd); s.setProperty('--lcdon', P.lcdOn); s.setProperty('--case', P.case_);
    host.style.setProperty('--a', P.amber);
  }
  function destroy() { dead = true; if (pending) cancelAnimationFrame(pending); }
  Object.assign(L, { frame, setTheme, destroy });
  return L;
}
