/* THE STACK: the tab strip, the rack face (PLAYER) and the shelf laid out (LIBRARY), as the
   gift's apps/hifi/index.js put them together. The shelf is read through the library contract:
   the app's library plus the files imported by hand this session (imports.js). */
import { mountFace } from '../face/index.js';
import { createLibrary } from './lib_ui.js';
import { createImports } from './imports.js';
import { loadAll } from './shelf_source.js';
import { thumbUrl } from '../face/art.js';

/**
 * @param {{root: HTMLElement, engine: any, settings: import('../../contracts/settings.js').Settings,
 *   imports: ReturnType<typeof createImports>, library: () => import('../../contracts/library.js').Library,
 *   t: (key: string) => string}} o
 */
export function mountStack(o) {
  const { root, engine, settings, imports } = o;
  root.classList.add('stack');
  const tabs = document.createElement('div');
  tabs.className = 'sttabs';
  tabs.setAttribute('role', 'tablist');
  const mkTab = (/** @type {string} */ id, /** @type {string} */ label) => {
    const b = document.createElement('button');
    b.className = 'sttab';
    b.textContent = label;
    b.dataset.tab = id;
    tabs.appendChild(b);
    return b;
  };
  const tPlayer = mkTab('player', o.t('face:tab.player')),
    tLib = mkTab('library', o.t('face:tab.library'));
  root.appendChild(tabs);

  /** @type {any} */
  let lib = null;
  const face = mountFace({
    host: root,
    engine,
    settings,
    importFiles: (files) => importFiles(files),
    setTab: (id) => setTab(id),
    onTheme: (P) => {
      if (lib) lib.setTheme(P);
    },
  });
  const S = face.S;
  lib = createLibrary(root, {
    S,
    say: face.say,
    persist: face.persist,
    play: (/** @type {number} */ i, /** @type {number[]} */ order) =>
      face.transport.playAt(i, order),
    toggle: () => face.transport.toggle(),
    skip: (/** @type {number} */ d) => face.transport.skip(d),
    seek: (/** @type {number} */ t) => face.transport.seek(t),
    setVol: (/** @type {number} */ v) => {
      S.vol = Math.max(0, Math.min(1, v));
      face.persist();
    },
    pickFiles: () => face.pickFiles(),
    importFiles: (/** @type {File[]} */ f) => importFiles(f),
    thumb: thumbUrl,
    setTab: (/** @type {string} */ id) => setTab(id),
    upNext: () => engine.queue.list().slice(engine.queue.index() + 1),
    queueAdd: (/** @type {number[]} */ idxs, /** @type {boolean} */ next) =>
      engine.queue.add(face.transport.tracksOf(idxs), next ? engine.queue.index() + 1 : undefined),
  });

  /** @param {string} id */
  function setTab(id) {
    tPlayer.classList.toggle('on', id === 'player');
    tLib.classList.toggle('on', id === 'library');
    face.show(id);
    lib.root.style.display = id === 'library' ? '' : 'none';
    if (id === 'library') {
      lib.setTheme(face.P);
      lib.refresh();
      lib.focus();
    }
  }
  tPlayer.addEventListener('click', () => setTab('player'));
  tLib.addEventListener('click', () => setTab('library'));

  async function reload() {
    S.loading = 1;
    const [mainDiscs, mine] = await Promise.all([
      loadAll(o.library(), 'library'),
      loadAll(imports.library(), 'imports'),
    ]);
    face.setList(mainDiscs.concat(mine));
    S.loading = 0;
    lib.refresh();
  }
  /** @param {File[]} files */
  async function importFiles(files) {
    const added = imports.add(files);
    if (!added.length) {
      face.say('NOTHING THERE THE TRAY CAN PLAY.');
      S.trayDir = -1;
      return;
    }
    await reload();
    S.trayDir = -1;
    face.say(added.length + (added.length === 1 ? ' DISC' : ' DISCS') + ' ON THE SHELF.');
    const first = S.list.findIndex((/** @type {any} */ d) => d.id === added[0].id);
    if (first >= 0) {
      S.folder = S.list[first].folder;
      await face.transport.playAt(first);
    }
  }
  /* the library tab's own frame (its mini player), driven from the face's loop */
  /* B09: every frame only while that tab shows; a slow check otherwise (idle CPU budget) */
  const tick = () => {
    if (stopped) return;
    if (S.tab === 'library' && !document.hidden) {
      lib.frame();
      requestAnimationFrame(tick);
    } else setTimeout(tick, 500);
  };
  let stopped = false;
  requestAnimationFrame(tick);
  setTab(S.tab === 'library' ? 'library' : 'player');
  return {
    face,
    lib,
    reload,
    setTab,
    importFiles,
    destroy() {
      stopped = true;
      face.destroy();
      lib.destroy();
    },
  };
}
