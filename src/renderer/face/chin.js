/* The chin under the face (the gift's apps/hifi/index.js "the buttons on the chin"), the
   search field laid over the glass and files dropped on the unit. LABEL and LABEL: CROP
   are gone with the vault they printed into (docs/handoff/B02.md). */
/** @param {any} X  the face's scope (face/index.js) */
export function attachChin(X) {
  const { S } = X.F;
  const { cv, wrap, search, pick } = X;
  const bar = document.createElement('div');
  bar.className = 'appbar';
  /* B19: the chin's buttons (LOAD, SAVE, FLAT at first) are a toolbar of the layout,
     drawn into this dock (src/renderer/layout/), so they can be moved, relabelled and pointed elsewhere */
  const dock = document.createElement('span');
  dock.className = 'chindock';
  bar.appendChild(dock);
  X.chinDock = dock;
  const info = document.createElement('span'); info.className = 'godword';
  bar.appendChild(info);
  wrap.after(bar);
  X.bar = bar;

  /* ---- the search slot ---- */
  X.startSearch = () => { S.searching = true; search.value = S.filter; search.style.display = 'block'; search.focus(); };
  X.endSearch = () => { S.searching = false; search.style.display = 'none'; cv.focus(); };
  const refocus = () => cv.focus();

  pick.addEventListener('change', () => X.commands.run('face.import', [...(pick.files || [])]).then(refocus));

  /* drag a file anywhere on the unit and the tray comes out to meet it */
  const stopEv = (/** @type {Event} */ e) => { e.preventDefault(); e.stopPropagation(); };
  wrap.addEventListener('dragover', (/** @type {DragEvent} */ e) => { stopEv(e); S.trayDir = 1; });
  wrap.addEventListener('dragenter', (/** @type {DragEvent} */ e) => { stopEv(e); S.trayDir = 1; });
  wrap.addEventListener('dragleave', (/** @type {DragEvent} */ e) => { stopEv(e); if (!S.loading) S.trayDir = -1; });
  wrap.addEventListener('drop', (/** @type {DragEvent} */ e) => {
    stopEv(e);
    X.commands.run('face.import', [...(e.dataTransfer?.files || [])]);
  });
  /* ui-only: a click anywhere on the unit gives the keys back to the face */
  wrap.addEventListener('mousedown', () => setTimeout(refocus, 0));

  /* the search field: a real text input, so Japanese and Korean go in through the input method */
  search.addEventListener('input', () => X.commands.run('face.filter', search.value));
  search.addEventListener('keydown', (/** @type {KeyboardEvent} */ ev) => {
    ev.stopPropagation();
    const c = X.gestures.searchKey(ev);
    if (c) X.commands.run(c.id);
  });
  search.addEventListener('blur', () => { if (S.searching) { S.searching = false; search.style.display = 'none'; } });
  search.addEventListener('mousedown', (/** @type {MouseEvent} */ ev) => ev.stopPropagation());
  X.relabelChin = () => relabel(X, info);
  X.relabelChin();
}

/* The hint line names the keys the user has now: a rebound or cleared key changes it.
   X.keyOf (set by app.js once the keymap is up) gives a command's first key, or ''. */
/** @type {[string, string[]][]} */
const HINT = [
  ['play', ['player.toggle']],
  ['seek', ['player.seek-back', 'player.seek-forward']],
  ['discs', ['player.prev', 'player.next']],
  ['eq', ['face.eq-preset-1', 'face.eq-preset-9']],
  ['bypass', ['face.eq-bypass']],
  ['library', ['face.tab']],
];
/** @param {any} X @param {HTMLElement} info */
function relabel(X, info) {
  const t = X.F.t;
  const keyOf = X.keyOf || (() => '');
  const up = (/** @type {string} */ s) => s.toLocaleUpperCase();
  const parts = [];
  for (const [k, ids] of HINT) {
    const keys = ids.map(keyOf);
    if (keys.some((x) => !x)) continue;
    parts.push(t(`face:hint.${k}`, { a: up(keys[0]), b: up(keys[keys.length - 1]) }));
  }
  parts.push(t('face:hint.drop'));
  info.textContent = parts.join(t('face:hint.sep'));
}
