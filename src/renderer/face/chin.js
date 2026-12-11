/* The chin under the face (the gift's apps/hifi/index.js "the buttons on the chin"), the
   search field laid over the glass and files dropped on the unit. LABEL and LABEL: CROP
   are gone with the vault they printed into (docs/handoff/B02.md). */
import { EQ_BANDS } from '../engine/legacy/chain.js';

/** @param {any} X  the face's scope (face/index.js) */
export function attachChin(X) {
  const { S } = X.F;
  const { cv, wrap, search, pick, say } = X;
  const bar = document.createElement('div');
  bar.className = 'appbar';
  const mk = (/** @type {string} */ t) => { const b = document.createElement('button'); b.className = 'appbtn'; b.textContent = t; b.style.whiteSpace = 'nowrap'; bar.appendChild(b); return b; };
  const bLoad = mk('LOAD'), bSave = mk('SAVE'), bFlat = mk('FLAT');
  const info = document.createElement('span'); info.className = 'godword';
  bar.appendChild(info);
  wrap.after(bar);
  X.bar = bar;

  /* ---- the search slot ---- */
  X.startSearch = () => { S.searching = true; search.value = S.filter; search.style.display = 'block'; search.focus(); };
  const endSearch = () => { S.searching = false; search.style.display = 'none'; cv.focus(); };

  /* ---- the buttons on the chin ------------------------------------------- */
  bLoad.addEventListener('click', () => { S.trayDir = 1; pick.click(); });
  pick.addEventListener('change', () => { const f = [].slice.call(pick.files); pick.value = ''; X.importFiles(f); cv.focus(); });
  /* the EQ is saved with the disc in the face's settings (the gift kept it in browser storage) */
  bSave.addEventListener('click', () => {
    const t = S.list[S.ix]; if (!t) return;
    X.settings.set('face.discEq', { ...X.settings.get('face.discEq'), [t.id]: S.eq.slice() });
    say('EQ SAVED WITH ' + t.name);
    cv.focus();
  });
  bFlat.addEventListener('click', () => {
    for (let i = 0; i < EQ_BANDS.length; i++) S.eq[i] = 0;
    say('EQ FLAT.'); cv.focus();
  });

  /* drag a file anywhere on the unit and the tray comes out to meet it */
  const stopEv = (/** @type {Event} */ e) => { e.preventDefault(); e.stopPropagation(); };
  wrap.addEventListener('dragover', (/** @type {DragEvent} */ e) => { stopEv(e); S.trayDir = 1; });
  wrap.addEventListener('dragenter', (/** @type {DragEvent} */ e) => { stopEv(e); S.trayDir = 1; });
  wrap.addEventListener('dragleave', (/** @type {DragEvent} */ e) => { stopEv(e); if (!S.loading) S.trayDir = -1; });
  wrap.addEventListener('drop', (/** @type {DragEvent} */ e) => {
    stopEv(e);
    const dt2 = e.dataTransfer;
    if (dt2 && dt2.files && dt2.files.length) X.importFiles([].slice.call(dt2.files)); else S.trayDir = -1;
  });
  wrap.addEventListener('mousedown', () => setTimeout(() => cv.focus(), 0));

  /* the search field: a real text input, so Japanese and Korean go in through the input method */
  search.addEventListener('input', () => { S.filter = search.value; S.scroll = 0; S.userScrolled = false; });
  search.addEventListener('keydown', (/** @type {KeyboardEvent} */ ev) => {
    ev.stopPropagation();
    if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === 'Escape') { ev.preventDefault(); if (S.filter) { S.filter = ''; search.value = ''; } else endSearch(); S.userScrolled = false; }
    else if (ev.key === 'Enter') { ev.preventDefault(); const v = X.list.view(); endSearch(); if (v.length) X.transport.playAt(v[0], v); }
  });
  search.addEventListener('blur', () => { if (S.searching) { S.searching = false; search.style.display = 'none'; } });
  search.addEventListener('mousedown', (/** @type {MouseEvent} */ ev) => ev.stopPropagation());
  info.textContent = 'SPACE · ARROWS · N/P · 1-9 EQ · B BYPASS · TAB LIBRARY · DROP FILES ON IT';
}
