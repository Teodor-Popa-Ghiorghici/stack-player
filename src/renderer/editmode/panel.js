/* The edit panel (B19): the layout picker, undo, redo, reset all and done at the top; the
   selected button's inspector; the tray (hidden buttons, and commands without a button);
   profiles. Every control runs a command; the panel is drawn again after each change. */
import { PRESET_IDS } from '../../shared/layout/presets.js';
import { whereIs, shownBars } from '../../shared/layout/doc.js';
import { drawInspector } from './inspector.js';
import { el, select } from './dom.js';

/** @param {{api: any, commands: any, selected: () => string | null}} o */
export function createEditPanel(o) {
  const { api, commands } = o;
  const { t, store } = api;
  const root = document.createElement('aside');
  root.className = 'em';
  root.setAttribute('aria-label', t('layout:edit.title'));
  /* ui-only: keys typed in the panel's fields are the field's, not the player's */
  root.addEventListener('keydown', (ev) => ev.stopPropagation());

  function draw() {
    if (!root.isConnected) return;
    const doc = store.current();
    root.replaceChildren();
    root.appendChild(el('h2', { key: 'layout:edit.title' }, t));

    const top = el('div', { cls: 'em-row' }, t);
    top.appendChild(select({ value: store.presetId(), testid: 'em-preset', label: t('layout:edit.preset'),
      options: PRESET_IDS.map((id) => [id, t(`layout:preset.${id}`)]), change: (v) => commands.run('layout.preset', v) }));
    top.appendChild(el('button', { key: 'layout:edit.undo', testid: 'em-undo', disabled: !store.canUndo(), click: () => commands.run('layout.undo') }, t));
    top.appendChild(el('button', { key: 'layout:edit.redo', testid: 'em-redo', disabled: !store.canRedo(), click: () => commands.run('layout.redo') }, t));
    top.appendChild(el('button', { key: 'layout:edit.resetAll', testid: 'em-reset-all', click: () => commands.run('layout.reset-all') }, t));
    top.appendChild(el('button', { key: 'layout:edit.done', testid: 'em-done', click: () => commands.run('layout.close') }, t));
    root.appendChild(top);
    root.appendChild(el('p', { key: 'layout:edit.hint', cls: 'em-hint' }, t));

    const id = o.selected();
    if (id && doc.buttons[id]) drawInspector(root, { api, commands, id, doc });
    else root.appendChild(el('p', { key: 'layout:edit.none', cls: 'em-hint' }, t));

    /* the tray: buttons on no toolbar, and commands no button runs */
    root.appendChild(el('h3', { key: 'layout:tray.hidden' }, t));
    const hidden = el('div', { cls: 'em-tray', testid: 'em-tray-hidden' }, t);
    const away = Object.keys(doc.buttons).filter((b) => !whereIs(doc, b));
    for (const b of away) {
      const chip = el('button', { cls: 'em-chip', text: api.bars.words(b, doc.buttons[b]), click: () => commands.run('layout.select', b) }, t);
      chip.dataset.button = b;
      chip.draggable = true;
      hidden.appendChild(chip);
    }
    if (!away.length) hidden.appendChild(el('span', { key: 'layout:tray.empty', cls: 'em-hint' }, t));
    root.appendChild(hidden);

    root.appendChild(el('h3', { key: 'layout:tray.commands' }, t));
    const used = new Set(Object.values(doc.buttons).flatMap((/** @type {any} */ b) => [b.cmd, ...(b.seq || [])]));
    const free = commands.list().filter((/** @type {any} */ c) => !c.hidden && !used.has(c.id) && !c.id.startsWith('layout.'));
    const bar = shownBars(doc).find((b) => b !== 'face') || null;
    const list = el('div', { cls: 'em-tray em-cmds', testid: 'em-tray-commands' }, t);
    for (const c of free) {
      const chip = el('button', { cls: 'em-chip', text: t(c.labelKey), click: () => commands.run('layout.add', { cmd: c.id, bar }) }, t);
      chip.dataset.cmd = c.id;
      chip.draggable = true;
      list.appendChild(chip);
    }
    root.appendChild(list);

    /* profiles: the theme, this layout and the keys together */
    root.appendChild(el('h3', { key: 'layout:profile.title' }, t));
    const pr = el('div', { cls: 'em-row' }, t);
    const name = /** @type {HTMLInputElement} */ (el('input', { testid: 'em-profile-name' }, t));
    name.placeholder = t('layout:profile.name');
    name.dataset.labelKey = 'layout:profile.name';
    pr.appendChild(name);
    pr.appendChild(el('button', { key: 'layout:profile.save', testid: 'em-profile-save', click: () => commands.run('layout.profile-save', name.value) }, t));
    root.appendChild(pr);
    for (const p of store.profiles()) {
      const row = el('div', { cls: 'em-row' }, t);
      row.appendChild(el('span', { text: p.name }, t));
      row.appendChild(el('button', { key: 'layout:profile.wear', click: () => commands.run('layout.profile-apply', p.name) }, t));
      row.appendChild(el('button', { key: 'layout:profile.delete', click: () => commands.run('layout.profile-delete', p.name) }, t));
      root.appendChild(row);
    }
  }

  return {
    draw,
    /** @param {boolean} on */
    show(on) {
      if (on && !root.isConnected) document.body.appendChild(root);
      if (!on) root.remove();
      draw();
    },
  };
}
