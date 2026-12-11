/* THE LIBRARY screen (B10): sources down the side, a paged and virtualized main area
   (albums grid, track tables, artists, genres, years, composers, folders, labels), search
   while typing, multi-select, drag to queue, undo for what changes files or tags. Every
   action is a library.* command (commands.js); every word comes from library.json. */
import { el, runner } from './dom.js';
import { createView } from './view.js';
import { createSide } from './side.js';
import { createBars } from './bars.js';
import { createDialogs } from './dialogs.js';
import { createMenu } from './menu.js';
import { createThumbs } from './thumbs.js';
import { createUndo } from '../../shared/library-view/undo.js';
import { count } from '../../shared/library-view/select.js';
import { tracksOf } from './resolve.js';
import { registerLibraryCommands } from './commands.js';
import { registerEditCommands } from './commands_edit.js';

/** @typedef {ReturnType<typeof mountLibrary>['L']} LibraryUi */

/**
 * @param {{host: HTMLElement, commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings, t: (k: string, p?: any) => string,
 *   engine: import('../../contracts/engine.js').Engine, library: () => import('../../contracts/library.js').Library,
 *   pickFolder: () => Promise<string | null>, pickFiles: () => void, setTab: (id: string) => void}} o
 */
export function mountLibrary(o) {
  const { settings, t, engine } = o;
  const commands = runner(o.commands);
  const root = el('div', 'lb');
  root.tabIndex = 0;
  root.style.display = 'none';
  o.host.appendChild(root);
  const top = el('div', 'lb-top');
  const body = el('div', 'lb-body');
  const main = el('div', 'lb-main');
  const bottom = el('div', 'lb-bottom');
  root.append(top, body, bottom);

  const queued = () => Math.max(0, engine.queue.list().length - engine.queue.index() - 1);
  const thumbs = createThumbs(o.library);
  const side = createSide({ host: body, commands, t, lib: o.library, queued, current: () => view.place().id });
  body.appendChild(main);
  const bars = createBars({ top, bottom, commands, t });
  const sortOf = () => ({ sort: settings.get('library.sort'), desc: !!settings.get('library.desc') });
  const view = createView({
    host: main,
    commands,
    t,
    columns: () => settings.get('library.columns'),
    cover: thumbs,
    nowId: () => engine.current()?.id ?? null,
    deps: {
      get lib() {
        return o.library();
      },
      t,
      sort: sortOf,
      queue: () => engine.queue.list().slice(engine.queue.index() + 1),
      roots: () => side.roots(),
    },
    onChange: () => {
      bars.setPicked(count(view.selection()));
      bars.setSort({ ...sortOf(), sortable: view.place().sortable });
      side.mark();
    },
  });
  const dialogs = createDialogs({ host: root, commands, t });
  const menu = createMenu({ host: root, commands });
  const undo = createUndo();
  /** the rows a drag started from */
  const drag = { items: /** @type {import('./places.js').Item[]} */ ([]) };

  const L = {
    root, view, side, bars, dialogs, menu, undo, drag, settings, engine, t, commands,
    lib: o.library,
    pickFolder: o.pickFolder,
    pickFiles: o.pickFiles,
    setTab: o.setTab,
    showing: () => root.style.display !== 'none',
    typing: () => {
      const a = document.activeElement;
      return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
    },
    /** Picked rows as tracks; the keyboard's row when nothing is picked. */
    async pickedTracks() {
      let items = await view.picked();
      if (!items.length && view.focus() >= 0) items = [/** @type {any} */ (view.item(view.focus()))].filter(Boolean);
      return tracksOf(o.library(), items);
    },
    /** @param {string} key @param {Record<string, string | number>} [p] @param {boolean} [canUndo] */
    say: (key, p, canUndo) => bars.say(t(key, p), canUndo),
  };
    const offCmds = [...registerLibraryCommands(o.commands, L), ...registerEditCommands(o.commands, L)];

  /* e2e perf specs reach the view through the element (no globals) */
  Object.defineProperty(root, 'stackLibrary', { value: L });

  /* ---- the mouse over rows and tiles ---- */
  /** @param {MouseEvent} ev */
  const hit = (ev) => {
    const tg = /** @type {HTMLElement} */ (ev.target);
    const cell = /** @type {HTMLElement | null} */ (tg.closest?.('[data-i]'));
    return { i: cell ? Number(cell.dataset.i) : -1, ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey, act: tg.dataset?.act || '', n: ev.detail, x: ev.clientX, y: ev.clientY };
  };
  const sc = view.scroller;
  sc.addEventListener('click', (ev) => commands.run('library.click', hit(ev)));
  sc.addEventListener('contextmenu', (ev) => (ev.preventDefault(), commands.run('library.menu', hit(ev))));
  sc.addEventListener('dragstart', (ev) => {
    ev.dataTransfer?.setData('text/plain', '');
    void commands.run('library.drag', hit(ev).i);
  });
  // ui-only: a click outside the menu closes it
  root.addEventListener('mousedown', (ev) => !(/** @type {HTMLElement} */ (ev.target).closest('.lb-menu')) && menu.close());

  /* ---- what changes under the screen ---- */
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let changed;
  const reload = () => {
    clearTimeout(changed);
    changed = setTimeout(() => {
      if (L.showing()) view.reload();
      side.render();
    }, 300);
  };
  /** @type {(() => void)[]} */
  const offs = [];
  let libOffs = /** @type {(() => void)[]} */ ([]);
  function listen() {
    libOffs.forEach((f) => f());
    const lib = o.library();
    libOffs = [lib.events.on('changed', reload), lib.events.on('scan', (p) => bars.scan(/** @type {any} */ (p)))];
  }
  offs.push(engine.events.on('track', () => view.repaint()));
  offs.push(engine.events.on('queue', () => (view.place().id === 'queue' ? view.reload() : view.repaint(), side.render())));

  return {
    root,
    L,
    /** The app's library changed (db or fake picked at boot). */
    attach() {
      listen();
      view.open(settings.get('library.place') || 'albums', { push: false });
      side.render();
    },
    refresh: () => (view.reload(), side.render()),
    focus: () => root.focus(),
    frame() {
      if (!L.showing()) return;
      bars.now(engine.current(), engine.state() === 'playing', engine.clock());
    },
    /** @param {Record<string, string>} P the face's palette */
    setTheme(P) {
      const s = root.style;
      s.setProperty('--a', P.amber);
      s.setProperty('--a2', P.cyan);
      s.setProperty('--lcd', P.lcd);
      s.setProperty('--lcdon', P.lcdOn);
      s.setProperty('--case', P.case_);
    },
    destroy() {
      offCmds.forEach((f) => f());
      offs.forEach((f) => f());
      libOffs.forEach((f) => f());
    },
  };
}
