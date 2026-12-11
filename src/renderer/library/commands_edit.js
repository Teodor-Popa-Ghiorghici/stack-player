/* Library commands, part two: what changes the library. Tags and files change without an
   "are you sure?"; each change leaves an Undo in the note and on Ctrl+Z. */
import { planMoveTo, planAutosort, reverse } from '../../shared/library-view/moves.js';
import { splitId } from './places.js';

/** @typedef {import('./index.js').LibraryUi} LibraryUi */
/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('./dialogs.js').Field} Field */

const INFO = ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNo', 'discNo', 'composer'];
const ALBUM = ['album', 'albumArtist', 'year', 'genre'];
const NUM = new Set(['year', 'trackNo', 'discNo']);

/** @param {import('../../contracts/commands.js').Commands} commands @param {LibraryUi} L @returns {(() => void)[]} */
export function registerEditCommands(commands, L) {
  /* a Ctrl key typed into the search box belongs to the box (Ctrl+Z, Ctrl+A) */
  const showing = () => L.showing() && !L.dialogs.isOpen() && !L.typing();
  /** @type {(() => void)[]} */
  const offs = [];
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} spec */
  const reg = (spec) => offs.push(commands.register({ scope: 'library', ...spec, labelKey: `library:cmd.${spec.id.slice(8)}` }));
  /** The database library's write side, or null for the fake (read-only). */
  const db = () => {
    const l = /** @type {any} */ (L.lib());
    return typeof l.edit === 'function' ? l : null;
  };
  const readOnly = () => (L.say('library:note.readOnly'), null);
  /** @param {Track[]} t */
  const none = (t) => (t.length ? false : (L.say('library:note.nothing'), true));

  /** The form for these tracks: one field per key, prefilled where they all agree. @param {Track[]} tracks @param {string[]} keys */
  async function form(tracks, keys, title) {
    const infos = await Promise.all(tracks.slice(0, 200).map((t) => db().info(t.id)));
    /** @type {Field[]} */
    const fields = keys.map((k) => {
      const vals = new Set(infos.map((i) => String(i?.[k] ?? '')));
      return { key: k, label: L.t(`library:field.${k}`), value: vals.size === 1 ? [...vals][0] : '', mixed: vals.size > 1, type: NUM.has(k) ? 'number' : 'text' };
    });
    return L.dialogs.open({ title, fields, ok: L.t('library:edit.save') });
  }
  /** @param {Track[]} tracks @param {Record<string, string>} changed */
  async function saveInfo(tracks, changed) {
    if (!Object.keys(changed).length) return;
    const undo = await db().edit(tracks.map((t) => t.id), changed);
    L.undo.push({ key: 'library:note.edited', params: { count: undo.length }, undo: () => db().unedit(undo) });
    L.say('library:note.edited', { count: undo.length }, true);
  }
  /** @param {{id: string, from: string, to: string}[]} plan */
  async function move(plan) {
    if (!plan.length) return L.say('library:note.nothingToMove');
    const r = await db().moveFiles(plan);
    if (r.done.length) L.undo.push({ key: 'library:note.moved', params: { count: r.done.length }, undo: () => db().moveFiles(reverse(r.done)) });
    L.say(r.failed.length ? 'library:note.movedSome' : 'library:note.moved', { count: r.done.length, failed: r.failed.length }, r.done.length > 0);
    if (r.failed.length) console.warn('library: moves failed', JSON.stringify(r.failed.slice(0, 5)));
  }

  reg({
    id: 'library.edit-info',
    when: showing,
    run: async () => {
      if (!db()) return readOnly();
      const t = await L.pickedTracks();
      if (none(t)) return;
      const ch = await form(t, INFO, L.t('library:edit.infoTitle', { count: t.length }));
      if (ch) await saveInfo(t, ch);
    },
  });
  reg({
    id: 'library.edit-album',
    when: showing,
    run: async () => {
      if (!db()) return readOnly();
      const [kind, id] = splitId(L.view.place().id);
      const picked = kind === 'album' ? [] : await L.pickedTracks();
      const albumId = kind === 'album' ? id : null;
      const ids = [...new Set(picked.map((x) => x.albumId).filter(Boolean))];
      const one = albumId || (ids.length === 1 ? ids[0] : null);
      const t = one ? (await L.lib().tracks({ albumId: one, limit: 5000 })).items : picked;
      if (none(t)) return;
      const ch = await form(t, ALBUM, L.t('library:edit.albumTitle'));
      if (ch) await saveInfo(t, ch);
      /* the album's id follows its name and artist: its old page would be empty */
      if (albumId && ch && Object.keys(ch).length) L.view.open('albums', { push: false });
    },
  });
  /* args: {name, tracks} from a drop on a label; else asks for the name */
  for (const on of [true, false]) {
    reg({
      id: on ? 'library.label' : 'library.unlabel',
      when: showing,
      run: async (/** @type {any} */ a) => {
        if (!db()) return readOnly();
        const t = a?.tracks || (await L.pickedTracks());
        if (none(t)) return;
        let name = a?.name;
        if (!name) {
          const labels = (await db().facets('label')).map((/** @type {any} */ f) => f.name);
          const r = await L.dialogs.open({ title: L.t(on ? 'library:edit.labelTitle' : 'library:edit.unlabelTitle', { count: t.length }), fields: [{ key: 'name', label: L.t('library:field.label'), value: '', list: labels }], ok: L.t(on ? 'library:edit.label' : 'library:edit.unlabel') });
          name = r?.name?.trim();
        }
        if (!name) return;
        const ids = await db().label(t.map((/** @type {Track} */ x) => x.id), name, on);
        L.undo.push({ key: 'library:note.labelled', undo: () => db().label(ids, name, !on) });
        L.say(on ? 'library:note.labelled' : 'library:note.unlabelled', { count: ids.length, name }, ids.length > 0);
      },
    });
  }
  reg({
    id: 'library.favourite',
    when: showing,
    run: async () => {
      if (!db()) return readOnly();
      const t = await L.pickedTracks();
      if (none(t)) return;
      const on = !t.every((x) => (x.rating || 0) >= 4);
      for (const x of t) await db().rate(x.id, on ? 5 : 0);
      const before = t.map((x) => [x.id, x.rating || 0]);
      L.undo.push({ key: 'library:note.favourite', undo: async () => { for (const [id, r] of before) await db().rate(id, r); } });
      L.say(on ? 'library:note.favourite' : 'library:note.unfavourite', { count: t.length }, true);
      L.view.reload();
    },
  });
  reg({
    id: 'library.move-to-folder',
    when: showing,
    run: async (folder) => {
      if (!db()) return readOnly();
      const t = await L.pickedTracks();
      if (none(t)) return;
      let to = typeof folder === 'string' ? folder : '';
      if (!to) {
        const r = await L.dialogs.open({ title: L.t('library:edit.moveTitle', { count: t.length }), fields: [{ key: 'folder', label: L.t('library:field.folder'), value: (await db().roots())[0] || '', browse: true }], ok: L.t('library:edit.move') });
        to = r?.folder?.trim() || '';
      }
      if (to) await move(planMoveTo(t, to));
    },
  });
  reg({
    id: 'library.autosort',
    when: showing,
    run: async () => {
      if (!db()) return readOnly();
      const t = await L.pickedTracks();
      if (none(t)) return;
      const genres = (await db().facets('genre')).map((/** @type {any} */ f) => f.name);
      await move(planAutosort(t, await db().roots(), L.t('library:edit.unknownGenre'), genres));
    },
  });
  reg({
    id: 'library.undo',
    keys: ['Ctrl+Z'],
    when: showing,
    run: async () => {
      const e = await L.undo.undo();
      L.say(e ? 'library:note.undone' : 'library:note.nothingToUndo');
      if (e) L.view.reload();
    },
  });
  reg({ id: 'library.dialog-submit', hidden: true, run: () => L.dialogs.submit() });
  reg({ id: 'library.dialog-close', hidden: true, run: () => L.dialogs.close() });
  reg({
    id: 'library.dialog-browse',
    hidden: true,
    run: async (key) => {
      const p = await L.pickFolder();
      if (p) L.dialogs.set(String(key), p);
    },
  });
  /* args: a folder path (tests, the first-run screen); else the system folder picker */
  reg({
    id: 'library.add-folder',
    icon: 'folder',
    run: async (path) => {
      const p = typeof path === 'string' && path ? path : await L.pickFolder();
      if (!p) return false;
      const l = /** @type {any} */ (L.lib());
      if (typeof l.addRoot !== 'function') return readOnly(), false;
      await l.addRoot(p);
      L.settings.set('library.firstRun', 'done');
      void l.scan();
      if (!L.showing()) L.setTab('library');
      L.view.open('albums');
      L.side.render();
      return true;
    },
  });
  reg({ id: 'library.rescan', icon: 'refresh', run: () => db()?.scan() });
  reg({ id: 'library.import', icon: 'import', run: () => L.pickFiles() });
  return offs;
}
