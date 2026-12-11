/* The mouse, the wheel and the keys on the face (the gift's apps/hifi/index.js). The
   handlers are the gift's own; B11 moves them onto commands. */

/** @param {any} X  the face's scope (face/index.js) */
export function attachInput(X) {
  const { S } = X.F;
  const { cv, transport: T, say, knobs: { KNOBS, spanOf, nudge, preset, digitOf }, list: { view, SORTS } } = X;
  const { at, hitAt, press } = X.press;
  const winL = X.listen;
  cv.addEventListener('mousedown', ev => {
    ev.stopPropagation(); cv.focus();
    const p = at(ev), h = hitAt(p);
    if (!h) return;
    if (h.k === 'btn') {
      if (h.id === 'search') { X.startSearch(); say('TYPE TO SEARCH \u2014 ESC CLEARS'); return; }
      if (h.id === 'sort') { S.sort = (S.sort + 1) % 4; S.userScrolled = false; say('ORDER BY ' + SORTS[S.sort]); return; }
      if (h.id === 'ab') { S.ab = true;
        const up = () => { S.ab = false; window.removeEventListener('mouseup', up); };
        window.addEventListener('mouseup', up); return; }
      press(h.id); return;
    }
    if (h.k === 'dir') { S.folder = h.id; S.scroll = 0; S.userScrolled = true; S.filter = ''; say('FOLDER: ' + h.id); return; }
    if (h.k === 'back') { S.folder = null; S.scroll = 0; S.userScrolled = false; return; }
    if (h.k === 'row') { S.drag = { k: 'row', from: h.id, moved: false }; return; }
    if (h.k === 'scrub') { T.seek((p.x - h.x - 2) / (h.w - 4) * S.dur); S.drag = { k: 'scrub', h: h }; return; }
    if (h.k === 'knob') { S.drag = { k: 'knob', id: h.id, y0: p.y, v0: KNOBS[h.id] ? KNOBS[h.id].get() : 0, h: h }; }
  });
  winL.on(window, 'mousemove', ev => {
    if (!S.drag) return;
    const p = at(ev);
    if (S.drag.k === 'scrub') { T.seek((p.x - S.drag.h.x - 2) / (S.drag.h.w - 4) * S.dur); return; }
    /* dragging a row into a new order is gone: the order is the library's (B10, B16) */
    if (S.drag.k === 'row') return;
    const k = KNOBS[S.drag.id]; if (!k) return;
    const d = (S.drag.y0 - p.y) / 90, sp = spanOf(k);   /* drag up to turn up */
    let v = S.drag.v0 + d * (sp[1] - sp[0]);
    v = Math.max(sp[0], Math.min(sp[1], v));
    if (k.detent != null && Math.abs(v - k.detent) < (sp[1] - sp[0]) * 0.03) v = k.detent;
    k.set(Math.round(v / k.step) * k.step);
  });
  winL.on(window, 'mouseup', () => {
    if (S.drag && S.drag.k === 'knob' && S.drag.id === 'vol') X.persist();
    if (S.drag && S.drag.k === 'row') T.playAt(S.drag.from, X.list.view());
    S.drag = null;
  });
  cv.addEventListener('mousemove', ev => { const h = hitAt(at(ev)); S.hover = h && h.k === 'row' ? h.id : -1; });
  cv.addEventListener('mouseleave', () => { S.hover = -1; });
  cv.addEventListener('wheel', ev => {
    const p = at(ev), h = hitAt(p);
    if (h && h.k === 'knob') { ev.preventDefault(); nudge(h.id, ev.deltaY < 0 ? 1 : -1); return; }
    if (p.x > 336 && p.x < 472 && p.y > 16 && p.y < 140) {
      ev.preventDefault();
      S.userScrolled = true;
      S.scroll += ev.deltaY > 0 ? 2 : -2;
    }
  }, { passive: false });

  cv.addEventListener('keydown', ev => {
    const k = ev.key;
    if (k === 'Tab') { ev.preventDefault(); X.setTab('library'); return; }
    if (k === ' ' || k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') ev.preventDefault();
    if (k === '/' ) { ev.preventDefault(); X.startSearch(); return; }
    if (k === ' ') { T.toggle(); return; }
    if (k === 'ArrowRight') { T.seek(S.pos + (ev.shiftKey ? 30 : 5)); return; }
    if (k === 'ArrowLeft')  { T.seek(S.pos - (ev.shiftKey ? 30 : 5)); return; }
    if (k === 'ArrowUp')    { nudge('vol', 2.5); return; }
    if (k === 'ArrowDown')  { nudge('vol', -2.5); return; }
    if (k === 'n' || k === 'N') { T.skip(1); return; }
    if (k === 'p' || k === 'P') { T.skip(-1); return; }
    if (k === 'b' || k === 'B') { press('eqon'); return; }
    if (k === 'm' || k === 'M') { press('mono'); return; }
    if (k === 'l' || k === 'L') { press('loud'); return; }
    if (k === 'v' || k === 'V') { press('style'); return; }
    const dg = digitOf(ev);
    if (dg && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { ev.preventDefault(); preset(dg); }
  });
  cv.addEventListener('keyup', ev => { if (ev.key === ' ') ev.preventDefault(); });
  /* a click on the chin moves focus off the canvas: while the face is showing and nothing
     is being typed into, the presets are heard from the document too (the canvas handles its
     own, so a key is never taken twice). The gift asked its window manager; here the face is
     the window. */
  const isFront = () => S.tab === 'player';
  winL.on(document, 'keydown', ev => {
    if (ev.target === cv || S.searching || ev.ctrlKey || ev.metaKey || ev.altKey || !isFront()) return;
    const tg = ev.target && ev.target.tagName;
    if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT' || (ev.target && ev.target.isContentEditable)) return;
    const dg = digitOf(ev);
    if (dg) { ev.preventDefault(); preset(dg); }
  });
}
