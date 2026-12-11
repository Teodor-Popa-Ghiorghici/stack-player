/* THE STACK: the tab strip, the rack face (PLAYER) and the library screen (LIBRARY, B10).
   The face's shelf is read through the library contract: the app's library plus the files
   imported by hand this session (imports.js). */
import { mountFace } from '../face/index.js';
import { mountLibrary } from './index.js';
import { createImports } from './imports.js';
import { loadAll } from './shelf_source.js';

/**
 * @param {{root: HTMLElement, engine: any, settings: import('../../contracts/settings.js').Settings,
 *   imports: ReturnType<typeof createImports>, library: () => import('../../contracts/library.js').Library,
 *   t: (key: string, p?: any) => string, commands: import('../../contracts/commands.js').Commands,
 *   pickFolder: () => Promise<string | null>}} o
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
    b.setAttribute('role', 'tab'); /* B22 */
    tabs.appendChild(b);
    return b;
  };
  const tPlayer = mkTab('player', o.t('face:tab.player')),
    tLib = mkTab('library', o.t('face:tab.library'));
  root.appendChild(tabs);

  /** @type {any} */
  let lib = null;
  const face = mountFace({
    t: o.t,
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
  lib = mountLibrary({
    host: root,
    commands: o.commands,
    settings,
    t: o.t,
    engine,
    library: o.library,
    pickFolder: o.pickFolder,
    pickFiles: () => face.pickFiles(),
    setTab: (id) => setTab(id),
  });

  /** @param {string} id */
  function setTab(id) {
    tPlayer.classList.toggle('on', id === 'player');
    tLib.classList.toggle('on', id === 'library');
    tPlayer.setAttribute('aria-selected', String(id === 'player')); /* B22 */
    tLib.setAttribute('aria-selected', String(id === 'library'));
    face.show(id);
    lib.root.style.display = id === 'library' ? '' : 'none';
    if (id === 'library') {
      lib.setTheme(face.P);
      lib.focus();
    }
  }
  tPlayer.addEventListener('click', () => o.commands.run('face.show-player').catch(console.error));
  tLib.addEventListener('click', () => o.commands.run('face.show-library').catch(console.error));

  /** @type {any} */
  let attached = null;
  /** @type {(() => void) | null} */
  let offChanged = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let shelfTimer;
  async function reload() {
    if (attached !== o.library()) {
      attached = o.library();
      lib.attach();
      offChanged?.();
      /* the face's shelf (every track) follows the library once a scan ends, not on each
         batch: reading 20,000 tracks mid-scan would slow the scan and every search */
      let scanning = false;
      const later = () => {
        clearTimeout(shelfTimer);
        shelfTimer = setTimeout(() => void reload(), 1000);
      };
      const offs = [
        attached.events.on('changed', () => !scanning && later()),
        attached.events.on('scan', (/** @type {any} */ p) => {
          scanning = p?.phase !== 'finish';
          if (!scanning) later();
        }),
      ];
      offChanged = () => offs.forEach((f) => f());
    }
    S.loading = 1;
    const [mainDiscs, mine] = await Promise.all([
      loadAll(o.library(), 'library'),
      loadAll(imports.library(), 'imports'),
    ]);
    face.setList(mainDiscs.concat(mine));
    S.loading = 0;
  }
  /** @param {File[]} files */
  async function importFiles(files) {
    const added = imports.add(files);
    if (!added.length) {
      face.say('face:note.nothingToPlay');
      S.trayDir = -1;
      return;
    }
    await reload();
    S.trayDir = -1;
    face.say('face:note.added', { count: added.length });
    const first = S.list.findIndex((/** @type {any} */ d) => d.id === added[0].id);
    if (first >= 0) {
      S.folder = S.list[first].folder;
      await face.transport.playAt(first);
    }
  }
  /* the library's now-playing line, four times a second while it shows */
  const tick = setInterval(() => lib.frame(), 250);
  setTab(S.tab === 'library' ? 'library' : 'player');
  return {
    face,
    lib,
    reload,
    setTab,
    importFiles,
    destroy() {
      clearInterval(tick);
      offChanged?.();
      face.destroy();
      lib.destroy();
    },
  };
}
