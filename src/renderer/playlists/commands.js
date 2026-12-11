/* B16: playlist commands: make, rename, move, delete (with Undo, never "are you sure?"),
   add and remove tracks, reorder, save the queue, .m3u8 in and out, pins. Commands take
   their arguments when given (specs, the palette with args) and ask with a small form
   or the system's file picker when not. */
import { PLACE_OF_KIND, KIND_OF_PLACE } from './places.js';
import { splitId } from '../library/places.js';
import { indices } from '../../shared/library-view/select.js';

/** @typedef {import('./index.js').PlaylistsCtx} PlaylistsCtx */
/** @typedef {import('../../contracts/library.js').Track} Track */

/** @param {PlaylistsCtx} P @returns {(() => void)[]} */
export function registerPlaylistCommands(P) {
  const { commands, t } = P;
  /** @type {(() => void)[]} */
  const offs = [];
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'> & {labelKey?: string}} spec */
  const reg = (spec) => offs.push(commands.register({ scope: 'library', labelKey: `playlists:cmd.${spec.id.slice(10)}`, ...spec }));
  const L = () => /** @type {import('../library/index.js').LibraryUi} */ (P.ui());
  const need = () => {
    const a = P.api();
    if (!a) L().say('playlists:note.noDb');
    return a;
  };
  /** The playlist a command is about: its argument, or the one showing. @param {unknown} arg */
  const target = (arg) => (typeof arg === 'string' && arg ? arg : splitId(L().view.place().id)[1]);
  /** @param {string} key @param {string} value @returns {Promise<string | null>} */
  async function ask(key, value) {
    const r = await L().dialogs.open({ title: t(`playlists:ask.${key}`), ok: t('playlists:ask.ok'), fields: [{ key: 'name', label: t('playlists:ask.name'), value }] });
    if (!r) return null;
    return (r.name ?? value).trim() || null;
  }
  /** @param {string} id @param {'list' | 'smart' | 'folder'} kind */
  const open = (id, kind) => commands.run('library.show', `${PLACE_OF_KIND[kind]}:${id}`);
  /** @param {string} id */
  const undoCreate = (id) => L().undo.push({ key: 'playlists:note.created', undo: async () => (await P.api()?.remove(id), P.redraw()) });
  /** The picked rows of a playlist place, as indexes into it. */
  const pickedIndexes = () => {
    const v = L().view;
    const s = indices(v.selection(), 100000);
    return s.length ? s : v.focus() >= 0 ? [v.focus()] : [];
  };
  const inList = () => L().showing() && !L().dialogs.isOpen() && !L().typing() && L().view.place().id.startsWith('playlist:');

  /** @param {'list' | 'folder'} kind */
  const maker = (kind) => async (/** @type {any} */ a = {}) => {
    const api = need();
    if (!api) return;
    const name = a.name ?? (await ask(kind === 'folder' ? 'newFolder' : 'newList', t(kind === 'folder' ? 'playlists:new.folder' : 'playlists:new.list')));
    if (!name) return;
    const tracks = /** @type {Track[] | undefined} */ (a.tracks)?.map((x) => x.id) ?? a.trackIds;
    const id = await api.create({ kind, name, parent: a.parent ?? null, tracks });
    undoCreate(id);
    L().say(kind === 'folder' ? 'playlists:note.folder' : 'playlists:note.created', { name, count: tracks?.length ?? 0 }, true);
    await P.redraw();
    if (a.open !== false && kind === 'list') await open(id, kind);
    return id;
  };
  reg({ id: 'playlists.new', icon: 'playlist', run: maker('list') });
  reg({ id: 'playlists.new-folder', run: maker('folder') });
  reg({ id: 'playlists.add-to-new', hidden: true, run: async () => maker('list')({ tracks: await L().pickedTracks() }) });
  reg({ id: 'playlists.save-queue', run: async (/** @type {any} */ a = {}) => maker('list')({ name: a.name, tracks: P.engine.queue.list() }) });

  reg({
    id: 'playlists.new-smart',
    run: async (/** @type {any} */ a = {}) => {
      const api = need();
      if (!api) return;
      const got = a.rules ? { name: a.name || t('playlists:new.smart'), rules: a.rules } : await P.builder.open({ name: t('playlists:new.smart'), rules: null });
      if (!got) return;
      const id = await api.create({ kind: 'smart', name: got.name, parent: a.parent ?? null, rules: got.rules });
      undoCreate(id);
      await P.redraw();
      await open(id, 'smart');
      return id;
    },
  });
  reg({
    id: 'playlists.edit-rules',
    hidden: true,
    run: async (arg) => {
      const api = need();
      const id = target(arg);
      if (!api || !id) return;
      const rules = await api.rules(id);
      const got = await P.builder.open({ name: P.rows.find((r) => r.id === id)?.name || '', rules });
      if (!got) return;
      const before = await api.setRules(id, got.rules);
      const oldName = got.name && got.name !== P.rows.find((r) => r.id === id)?.name ? await api.rename(id, got.name) : null;
      L().undo.push({ key: 'playlists:note.rules', undo: async () => (await api.setRules(id, before), oldName && (await api.rename(id, oldName)), P.redraw()) });
      L().say('playlists:note.rules', {}, true);
      await P.redraw();
    },
  });
  reg({ id: 'playlists.reshuffle', hidden: true, run: async (arg) => (await P.api()?.reseed(target(arg)), P.redraw()) });
  reg({
    id: 'playlists.rename',
    hidden: true,
    run: async (/** @type {any} */ arg) => {
      const api = need();
      const id = typeof arg === 'object' && arg ? arg.id : target(arg);
      if (!api || !id) return;
      const name = typeof arg === 'object' && arg?.name ? arg.name : await ask('rename', P.rows.find((r) => r.id === id)?.name || '');
      if (!name) return;
      const old = await api.rename(id, name);
      L().undo.push({ key: 'playlists:note.renamed', undo: async () => (await api.rename(id, old), P.redraw()) });
      L().say('playlists:note.renamed', { name }, true);
      await P.redraw();
    },
  });
  reg({
    id: 'playlists.delete',
    hidden: true,
    run: async (arg) => {
      const api = need();
      const id = target(arg);
      const row = P.rows.find((r) => r.id === id);
      if (!api || !row) return;
      const snap = await api.remove(id);
      L().undo.push({ key: 'playlists:note.deleted', undo: async () => (await api.restore(snap), P.redraw()) });
      for (const r of snap.rows) await commands.run('playlists.unpin', `${PLACE_OF_KIND[/** @type {'list'} */ (r.kind)]}:${r.id}`);
      L().say('playlists:note.deleted', { name: row.name }, true);
      if (splitId(L().view.place().id)[1] === id && KIND_OF_PLACE[splitId(L().view.place().id)[0]]) await commands.run('library.show', 'history');
      await P.redraw();
    },
  });
  reg({
    id: 'playlists.move',
    hidden: true,
    run: async (/** @type {any} */ a) => {
      const api = need();
      if (!api || !a?.id) return;
      const was = await api.move(a.id, a.parent ?? null, a.before ?? null);
      L().undo.push({ key: 'playlists:note.moved', undo: async () => (await api.place(a.id, was), P.redraw()) });
      await P.redraw();
    },
  });
  reg({
    id: 'playlists.toggle-folder',
    hidden: true,
    run: (id) => {
      const cur = /** @type {string[]} */ (P.settings.get('playlists.collapsed'));
      P.settings.set('playlists.collapsed', cur.includes(String(id)) ? cur.filter((x) => x !== String(id)) : [...cur, String(id)]);
      return P.redraw();
    },
  });

  /* ---- tracks in and out ---- */
  /** @param {string} id @param {Track[]} tracks @param {string} name */
  async function addTo(id, tracks, name) {
    const api = need();
    if (!api || !tracks.length) return;
    const before = await api.add(id, tracks.map((x) => x.id));
    L().undo.push({ key: 'playlists:note.added', undo: async () => (await api.setItems(id, before), P.redraw()) });
    L().say('playlists:note.added', { count: tracks.length, name }, true);
    await P.redraw();
  }
  reg({
    id: 'playlists.add-to',
    hidden: true,
    run: async (/** @type {any} */ a) => {
      if (a?.id) return addTo(a.id, a.tracks || (await L().pickedTracks()), P.rows.find((r) => r.id === a.id)?.name || '');
      /* no playlist named: a menu of them where the right-click menu was */
      const box = L().root.querySelector('.lb-menu')?.getBoundingClientRect();
      const lists = P.rows.filter((r) => r.kind === 'list').sort((x, y) => x.name.localeCompare(y.name));
      L().menu.open(box?.left ?? 200, box?.top ?? 200, [
        { label: t('playlists:cmd.add-to-new'), id: 'playlists.add-to-new' },
        ...(lists.length ? /** @type {const} */ (['-']) : []),
        ...lists.map((r) => ({ label: r.name, id: 'playlists.add-to', args: { id: r.id } })),
      ]);
    },
  });
  reg({ id: 'playlists.drop', hidden: true, run: (/** @type {any} */ a) => addTo(a.target, a.tracks, P.rows.find((r) => r.id === a.target)?.name || '') });
  reg({
    id: 'playlists.remove-items',
    keys: ['Delete'],
    when: inList,
    run: async () => {
      const api = need();
      const id = target(null);
      const at = pickedIndexes();
      if (!api || !at.length) return;
      const before = await api.removeAt(id, at);
      L().undo.push({ key: 'playlists:note.removed', undo: async () => (await api.setItems(id, before), P.redraw()) });
      L().say('playlists:note.removed', { count: at.length }, true);
      await P.redraw();
    },
  });
  /** @param {-1 | 1} step */
  const shift = (step) => async () => {
    const api = need();
    const id = target(null);
    const at = pickedIndexes();
    if (!api || !at.length) return;
    const to = step < 0 ? Math.max(0, at[0] - 1) : at[at.length - 1] + 2;
    const before = await api.reorder(id, at, to);
    L().undo.push({ key: 'playlists:note.reordered', undo: async () => (await api.setItems(id, before), P.redraw()) });
    const first = step < 0 ? Math.max(0, at[0] - 1) : Math.min(before.length - at.length, at[0] + 1);
    await P.redraw();
    L().view.click(first, {});
    if (at.length > 1) L().view.click(first + at.length - 1, { shift: true });
  };
  reg({ id: 'playlists.move-up', keys: ['Alt+ArrowUp'], when: inList, run: shift(-1) });
  reg({ id: 'playlists.move-down', keys: ['Alt+ArrowDown'], when: inList, run: shift(1) });

  /* ---- files ---- */
  reg({
    id: 'playlists.import',
    run: async (/** @type {any} */ a = {}) => {
      const api = need();
      if (!api) return;
      const file = a.file ?? (await P.bridge.playlists?.open());
      if (!file) return;
      const r = await api.importFile(file, a.parent ?? null);
      undoCreate(r.id);
      L().say(r.missing ? 'playlists:note.importedMissing' : 'playlists:note.imported', { name: r.name, count: r.matched, missing: r.missing }, true);
      if (r.missing) P.bridge.log('warn', 'playlist entries not in the library', { file, missing: r.missing, first: r.missingPaths });
      await P.redraw();
      await open(r.id, 'list');
      return r;
    },
  });
  reg({
    id: 'playlists.export',
    hidden: true,
    run: async (/** @type {any} */ a) => {
      const api = need();
      const id = typeof a === 'object' && a ? a.id : target(a);
      const row = P.rows.find((r) => r.id === id);
      if (!api || !row) return;
      const file = (typeof a === 'object' && a?.file) || (await P.bridge.playlists?.save('playlist', row.name));
      if (!file) return;
      const r = await api.exportFile(id, file);
      L().say('playlists:note.exported', { count: r.count, file: r.file });
      return r;
    },
  });
  reg({
    id: 'playlists.export-listens',
    run: async (/** @type {any} */ a = {}) => {
      const api = need();
      if (!api) return;
      const file = a.file ?? (await P.bridge.playlists?.save('listens', t('playlists:new.listensFile')));
      if (!file) return;
      const r = await api.exportListens(file, a.year);
      L().say('playlists:note.listensExported', { count: r.count, file: r.file });
      return r;
    },
  });

  /* ---- pins ---- */
  reg({
    id: 'playlists.pin',
    run: async (arg) => {
      const place = typeof arg === 'string' && arg ? arg : L().view.place().id;
      if (place.startsWith('search:') || P.pinned(place)) return;
      const name = L().root.querySelector('.lb-head h2')?.textContent || place;
      P.settings.set('playlists.pinned', [...P.pins(), { place, name: arg && typeof arg === 'string' && arg !== L().view.place().id ? P.rows.find((r) => r.id === splitId(place)[1])?.name || name : name }]);
      await P.redraw();
    },
  });
  reg({
    id: 'playlists.unpin',
    hidden: true,
    run: async (arg) => {
      const place = typeof arg === 'string' && arg ? arg : L().view.place().id;
      if (!P.pinned(place)) return;
      P.settings.set('playlists.pinned', P.pins().filter((p) => p.place !== place));
      await P.redraw();
    },
  });
  return offs;
}
