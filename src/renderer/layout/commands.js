/* The layout's commands (B19). Everything edit mode does is one of these, so the keys,
   the palette and the tests reach it the same way as the mouse. */
import { moveButton, hideButton, setButton, addButton, resizeSplit, showTab, resetButton, pressOf } from '../../shared/layout/edits.js';
import { PRESET_IDS } from '../../shared/layout/presets.js';
import { labelKeyOf } from './toolbar.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   store: ReturnType<typeof import('./store.js').createLayoutStore>,
 *   ui: {editing: () => boolean, setEditing: (on: boolean) => void, select: (id: string | null) => void, note: (key: string, p?: any) => void},
 *   profile: {now: () => {theme: string, keys?: unknown}, wear: (p: import('../../shared/layout/file.js').Profile) => Promise<void>},
 *   playQueueAt: (i: number) => Promise<unknown>}} o
 */
export function registerLayoutCommands(o) {
  const { commands, store, ui } = o;
  const known = { commands: (/** @type {string} */ id) => commands.has(id) };
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'> & {label?: string}} spec */
  const reg = ({ label, ...spec }) => commands.register({ labelKey: label || `layout:cmd.${spec.id.slice(7)}`, ...spec });
  /** an edit that cannot be made is a note, not a crash */
  const edit = (/** @type {(d: any) => any} */ fn, /** @type {string} */ why) => {
    try {
      return store.edit(fn, why);
    } catch (e) {
      ui.note('layout:note.refused', { why: String(/** @type {any} */ (e)?.message || e) });
      throw e;
    }
  };
  const btn = (/** @type {string} */ id) => store.current().buttons[id];

  reg({ id: 'layout.edit', icon: 'wrench', keys: ['Ctrl+Shift+L'], toggled: () => ui.editing(), run: () => ui.setEditing(!ui.editing()) });
  reg({ id: 'layout.close', hidden: true, run: () => ui.setEditing(false) });
  reg({ id: 'layout.preset', hidden: true, run: (id) => (ui.select(null), store.setPreset(String(id))) });
  for (const id of PRESET_IDS) reg({ id: `layout.preset-${id}`, label: `layout:cmdPreset.${id}`, run: () => commands.run('layout.preset', id) });

  /* a press: the button's sequence, or its one command; in edit mode a press selects it */
  reg({
    id: 'layout.press',
    hidden: true,
    run: async (id) => {
      const b = btn(String(id));
      if (!b) return;
      if (ui.editing()) return ui.select(String(id));
      for (const c of pressOf(b)) await commands.run(c);
    },
  });
  /* a right-click: the button's right-click command, or the rename menu */
  reg({
    id: 'layout.alt',
    hidden: true,
    run: (a) => {
      const b = btn(String(a.id));
      if (!b) return;
      if (ui.editing()) return ui.select(String(a.id));
      if (b.alt) return commands.run(b.alt);
      return commands.run('labels.menu', { key: labelKeyOf(a.id, b), x: a.x, y: a.y });
    },
  });

  reg({ id: 'layout.select', hidden: true, run: (id) => ui.select(id == null ? null : String(id)) });
  reg({ id: 'layout.move', hidden: true, run: (a) => edit((d) => moveButton(d, a.id, a.bar, a.index), 'move') });
  reg({ id: 'layout.hide', hidden: true, run: (id) => edit((d) => hideButton(d, String(id)), 'hide') });
  reg({
    id: 'layout.add',
    hidden: true,
    run: (a) => {
      /** @type {string} */
      let made = '';
      return edit((d) => { const r = addButton(d, a.cmd, a.bar ?? null, a.index); made = r.id; return r.doc; }, 'add').then(() => (ui.select(made), made));
    },
  });
  reg({ id: 'layout.set', hidden: true, run: (a) => edit((d) => setButton(d, a.id, a.patch, known), 'set') });
  /* the words go to labels.json (B14) under the button's key, so they win in every language */
  reg({
    id: 'layout.relabel',
    hidden: true,
    run: (a) => {
      const b = btn(a.id);
      if (!b) return;
      const key = labelKeyOf(a.id, b);
      return String(a.name || '').trim() ? commands.run('labels.set', { key, name: String(a.name) }) : commands.run('labels.reset', key);
    },
  });
  reg({
    id: 'layout.reset-button',
    hidden: true,
    run: async (id) => {
      const b = btn(String(id));
      if (!b) return;
      const key = labelKeyOf(String(id), b);
      await edit((d) => resetButton(d, store.presetDoc(), String(id)), 'reset');
      await commands.run('labels.reset', key).catch(() => {});
      if (!store.current().buttons[String(id)]) ui.select(null);
    },
  });
  reg({ id: 'layout.reset-all', run: () => (ui.select(null), store.resetAll()) });
  reg({ id: 'layout.undo', when: () => ui.editing(), run: () => store.undo() });
  reg({ id: 'layout.redo', when: () => ui.editing(), run: () => store.redo() });
  reg({ id: 'layout.resize', hidden: true, run: (a) => edit((d) => resizeSplit(d, a.path, a.i, a.share), 'resize') });
  reg({ id: 'layout.tab', hidden: true, run: (a) => edit((d) => showTab(d, a.path, a.i), 'tab') });

  reg({
    id: 'layout.profile-save',
    hidden: true,
    run: async (name) => {
      const p = await store.saveProfile(String(name || ''), o.profile.now());
      ui.note('layout:note.profileSaved', { name: p.name });
      return p.name;
    },
  });
  reg({
    id: 'layout.profile-apply',
    hidden: true,
    run: async (name) => {
      const p = store.applyProfile(String(name));
      await o.profile.wear(p);
      ui.note('layout:note.profileWorn', { name: p.name });
    },
  });
  reg({ id: 'layout.profile-delete', hidden: true, run: (name) => store.removeProfile(String(name)) });
  reg({ id: 'layout.queue-play', hidden: true, run: (i) => o.playQueueAt(Number(i)) });
}
