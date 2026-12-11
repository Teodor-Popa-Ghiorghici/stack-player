/* Library commands, part one: where to look, how to move, what plays. Every button, row
   click and key on the library screen ends up here (commands_edit.js has the changes). */
import { VIEWS, SOURCES, splitId, EXTRA_PLACES, EXTRA_DROPS, MENU_EXTRA } from './places.js';
import { tracksOf } from './resolve.js';
import { has } from '../../shared/library-view/select.js';
import { COLUMN_IDS } from './cells.js';

/** @typedef {import('./index.js').LibraryUi} LibraryUi */
/** @typedef {import('../../contracts/library.js').Track} Track */

const NAV = /** @type {Record<string, string>} */ ({ down: 'ArrowDown', up: 'ArrowUp', left: 'ArrowLeft', right: 'ArrowRight', 'page-down': 'PageDown', 'page-up': 'PageUp', home: 'Home', end: 'End' });

/** @param {import('../../contracts/commands.js').Commands} commands @param {LibraryUi} L @returns {(() => void)[]} */
export function registerLibraryCommands(commands, L) {
  const { view, engine, settings } = L;
  /* a Ctrl key typed into the search box belongs to the box (Ctrl+Z, Ctrl+A) */
  const showing = () => L.showing() && !L.dialogs.isOpen() && !L.typing();
  /** @type {(() => void)[]} */
  const offs = [];
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} spec */
  const reg = (spec) => offs.push(commands.register({ scope: 'library', ...spec, labelKey: `library:cmd.${spec.id.slice(8)}` }));
  /** the place to go back to when the search box is cleared */
  let beforeSearch = '';

  /** @param {string} id */
  function show(id) {
    if (!L.showing()) L.setTab('library');
    L.menu.close();
    view.open(id);
    if ([...VIEWS, ...SOURCES].includes(id) || /^(label|folder):/.test(id) || EXTRA_PLACES.has(splitId(id)[0])) settings.set('library.place', id);
    if (!id.startsWith('search:')) L.bars.q.value = '';
  }
  /** @param {Track[]} list @param {number} [start] */
  async function play(list, start = 0) {
    if (!list.length) return;
    await engine.queue.set(list, Math.max(0, start));
    await engine.play();
  }
  /** Every track of the place, up to 5,000, and where track row i is among them. @param {number} [i] */
  async function placeTracks(i = -1) {
    const p = view.place();
    const total = view.total();
    const from = total > 5000 && i > 0 ? i : 0;
    const items = await view.pager().slice(from, Math.min(total, from + 5000));
    const tracks = items.flatMap((it) => (it.type === 'track' ? [it.track] : []));
    if (!tracks.length && p.query) return { tracks: (await L.lib().tracks({ ...p.query, limit: 5000 })).items, start: 0 };
    const at = i >= 0 ? view.item(i) : undefined;
    return { tracks, start: at?.type === 'track' ? Math.max(0, tracks.findIndex((t) => t.id === at.track.id)) : 0 };
  }
  /** @param {number} i */
  async function open(i) {
    const it = view.item(i);
    if (!it) return;
    if (it.type === 'track') {
      const p = await placeTracks(i);
      return play(p.tracks, p.start);
    }
    if (it.type === 'album') return show(`album:${it.album.id}`);
    if (it.type === 'artist') return show(`artist:${it.artist.id}`);
    if (it.type === 'facet') return show(`${it.kind}:${it.facet.key}`);
    if (it.type === 'folder') return show(`folder:${it.folder.path}`);
  }

  for (const v of [...VIEWS, ...SOURCES]) reg({ id: `library.show-${v}`, icon: 'library', run: () => show(v) });
  reg({ id: 'library.show', hidden: true, run: (id) => typeof id === 'string' && show(id) });
  reg({ id: 'library.back', keys: ['Backspace', 'Alt+ArrowLeft'], when: showing, run: () => view.back() });
  reg({ id: 'library.show-player', keys: ['Tab'], when: showing, run: () => L.setTab('player') });
  reg({ id: 'library.play-pause', keys: ['Space'], when: showing, run: () => commands.run('player.toggle') });
  reg({
    id: 'library.focus-search',
    keys: ['Ctrl+F', '/'],
    when: () => L.showing(),
    run: () => (L.showing() || L.setTab('library'), L.bars.q.focus(), L.bars.q.select()),
  });
  /* results while typing: each keystroke opens the search place for the text so far */
  reg({
    id: 'library.search',
    hidden: true,
    run: (text) => {
      const q = String(text ?? '').trim();
      const cur = view.place().id;
      if (!cur.startsWith('search:')) beforeSearch = cur;
      if (!q) return view.open(beforeSearch || 'albums', { push: false });
      /* the next keystroke swaps the rows in place: no rebuild, no flash */
      if (cur.startsWith('search:')) return view.reload(`search:${q}`);
      return view.open(`search:${q}`, { push: false });
    },
  });
  reg({
    id: 'library.search-key',
    hidden: true,
    run: async (key) => {
      if (key === 'Escape') {
        L.bars.q.value = '';
        await commands.run('library.search', '');
        L.root.focus();
      } else if (key === 'Enter' || key === 'ArrowDown') {
        L.root.focus();
        view.nav('Home', false);
        if (key === 'Enter') await open(0);
      }
    },
  });
  reg({
    id: 'library.click',
    hidden: true,
    run: async (/** @type {any} */ a) => {
      L.menu.close();
      if (!a || a.i < 0) return view.clear();
      if (a.act === 'play') {
        const it = view.item(a.i);
        return it && play(await tracksOf(L.lib(), [it]));
      }
      /* the second click of a double click opens or plays the row */
      if (a.n >= 2 && !a.ctrl && !a.shift) return open(a.i);
      view.click(a.i, a);
      L.root.focus();
    },
  });
  reg({ id: 'library.open', hidden: true, run: (i) => open(Number(i)) });
  reg({ id: 'library.open-focused', keys: ['Enter'], when: showing, run: () => open(view.focus()) });
  for (const [name, key] of Object.entries(NAV)) {
    reg({ id: `library.nav-${name}`, keys: [key], when: showing, run: () => view.nav(key, false) });
    reg({ id: `library.extend-${name}`, keys: [`Shift+${key}`], when: showing, run: () => view.nav(key, true) });
  }
  reg({ id: 'library.select-all', keys: ['Ctrl+A'], when: showing, run: () => view.selectAll() });
  reg({ id: 'library.clear-selection', keys: ['Escape'], when: () => L.showing(), run: () => (L.menu.isOpen() ? L.menu.close() : view.clear()) });
  reg({ id: 'library.play', icon: 'play', when: showing, run: async () => play(await L.pickedTracks()) });
  reg({
    id: 'library.play-next',
    when: showing,
    run: async () => {
      const t = await L.pickedTracks();
      engine.queue.add(t, engine.queue.index() + 1);
      L.say('library:note.playNext', { count: t.length });
    },
  });
  reg({
    id: 'library.queue',
    when: showing,
    run: async () => {
      const t = await L.pickedTracks();
      engine.queue.add(t);
      L.say('library:note.queued', { count: t.length });
    },
  });
  reg({ id: 'library.play-all', when: showing, run: async () => play((await placeTracks()).tracks) });
  reg({
    id: 'library.shuffle-all',
    when: showing,
    run: async () => {
      const t = [...(await placeTracks()).tracks];
      for (let i = t.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [t[i], t[j]] = [t[j], t[i]];
      }
      return play(t);
    },
  });
  reg({
    id: 'library.menu',
    hidden: true,
    run: (/** @type {any} */ a) => {
      if (a.i >= 0 && !has(view.selection(), a.i)) view.click(a.i, {});
      const ids = ['play', 'play-next', 'queue', '-', 'edit-info', 'edit-album', 'label', 'unlabel', 'favourite', '-', 'move-to-folder', 'autosort'];
      L.menu.open(a.x, a.y, [...ids.map((x) => (x === '-' ? x : { label: L.t(`library:cmd.${x}`), id: `library.${x}` })), ...MENU_EXTRA.flatMap((f) => f(view.place().id))]);
    },
  });
  /* drag rows to Up next or onto a label in the sidebar */
  reg({
    id: 'library.drag',
    hidden: true,
    run: async (i) => {
      if (!has(view.selection(), Number(i))) view.click(Number(i), {});
      L.drag.items = await view.picked();
    },
  });
  reg({
    id: 'library.drop',
    hidden: true,
    run: async (target) => {
      const items = L.drag.items;
      L.drag.items = [];
      if (!items.length || typeof target !== 'string') return;
      const t = await tracksOf(L.lib(), items);
      if (target === 'queue') return engine.queue.add(t), L.say('library:note.queued', { count: t.length });
      const [kind, name] = splitId(target);
      if (kind === 'label') return commands.run('library.label', { name, tracks: t });
      if (EXTRA_DROPS.has(kind)) return commands.run(/** @type {string} */ (EXTRA_DROPS.get(kind)), { target: name, tracks: t });
    },
  });
  reg({
    id: 'library.sort',
    hidden: true,
    run: (key) => {
      if (settings.get('library.sort') === key) settings.set('library.desc', !settings.get('library.desc'));
      else settings.set('library.sort', key), settings.set('library.desc', false);
      view.open(view.place().id, { push: false });
    },
  });
  reg({ id: 'library.reverse', run: () => (settings.set('library.desc', !settings.get('library.desc')), view.open(view.place().id, { push: false })) });
  reg({
    id: 'library.toggle-column',
    hidden: true,
    run: (c) => {
      const cur = /** @type {string[]} */ (settings.get('library.columns'));
      const next = cur.includes(c) ? cur.filter((x) => x !== c) : COLUMN_IDS.filter((x) => x === c || cur.includes(x));
      if (next.length) settings.set('library.columns', next);
      view.rebuild();
    },
  });
  reg({
    id: 'library.columns-menu',
    run: () => {
      const cur = /** @type {string[]} */ (settings.get('library.columns'));
      const r = L.root.getBoundingClientRect();
      L.menu.open(r.left + 300, r.top + 34, COLUMN_IDS.map((c) => ({ label: `${cur.includes(c) ? '✓' : '  '} ${L.t(`library:col.${c}`)}`, id: 'library.toggle-column', args: c })));
    },
  });
  return offs;
}
