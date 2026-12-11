/* The theme editor: pick a theme, change any token or texture and see the whole app
   change as you do (the app is the preview), contrast warnings at 4.5:1, undo and redo,
   duplicate, import, export, delete. A starter theme is never changed: the first edit
   makes a copy. Edits are saved to <userData>/themes/ a moment after they stop. */
import { createHistory } from '../../shared/theme/history.js';
import { validateTheme } from '../../shared/theme/schema.js';
import { resolveTheme, serializeTheme, freeId } from '../../shared/theme/resolve.js';
import { contrastWarnings } from '../../shared/theme/contrast.js';
import { LIMITS } from '../../shared/theme/schema.js';
import { errorText } from './notes.js';
import { ALBUM_MODES } from '../../shared/theme/tokens.js';
import { el, tokenRows, textureRows, textureFor } from './editor_fields.js';
import { createEditorFrame } from './editor_frame.js';

/** @param {any} o  {commands, settings, i18n, bridge, catalog, wear, choose, current, notes, installed, preview} */
export function createThemeEditor(o) {
  const { commands, i18n } = o;
  const t = i18n.t;
  const frame = createEditorFrame({ commands, t });
  const { root, box } = frame;
  /** @type {any} */
  let draft = null;
  /** @type {import('./catalog.js').Entry | null} */
  let entry = null;
  const history = createHistory(/** @type {any} */ (null));
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let saveTimer;

  const clone = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x));
  /** "<name> (copy)", the name cut so the whole stays within the limit @param {string} name */
  const copyName = (name) => {
    const room = LIMITS.text - (t('theme:editor.copyName', { name: '' }).length);
    return t('theme:editor.copyName', { name: name.slice(0, Math.max(1, room)).trim() });
  };
  function load() {
    entry = o.current() || null;
    draft = entry ? clone(entry.theme) : null;
    history.reset(draft);
  }

  function render() {
    if (root.hidden || !draft || !entry) return;
    const head = el('header', 'ovl-head th-head');
    head.append(el('h2', '', t('theme:editor.title')));
    const pick = /** @type {HTMLSelectElement} */ (el('select', 'th-in th-pick'));
    for (const e of o.catalog.list()) {
      const op = /** @type {HTMLOptionElement} */ (el('option', '', e.starter ? t(`theme:starter.${e.id}`) : e.theme.name));
      op.value = e.id;
      pick.append(op);
    }
    pick.value = entry.id;
    pick.dataset.cmd = 'theme.set';
    pick.setAttribute('aria-label', t('theme:editor.pick'));
    head.append(pick, frame.btn(t('theme:editor.undo'), 'theme.undo', undefined, !history.canUndo()),
      frame.btn(t('theme:editor.redo'), 'theme.redo', undefined, !history.canRedo()),
      frame.btn(t('theme:editor.duplicate'), 'theme.duplicate'), frame.btn(t('theme:cmd.import'), 'theme.import'),
      frame.btn(t('theme:cmd.export'), 'theme.export'));
    if (!entry.starter) head.append(frame.btn(t('theme:editor.delete'), 'theme.delete'));
    head.append(frame.btn(t('theme:editor.close'), 'theme.close'));

    const meta = el('div', 'th-meta');
    if (entry.starter) meta.append(el('p', 'th-hint', t('theme:editor.starterHint')));
    else {
      const name = /** @type {HTMLInputElement} */ (el('input', 'th-in th-wide'));
      name.value = draft.name; name.dataset.edit = JSON.stringify(['name']); name.dataset.as = 'text';
      name.setAttribute('aria-label', t('theme:field.name'));
      meta.append(el('span', 'th-name', t('theme:field.name')), name);
    }
    meta.append(el('span', 'th-name', t('theme:field.album')), frame.select(['albumColour'], ALBUM_MODES.map((m) => [m, t(`theme:album.${m}`)]), draft.albumColour || 'full'));
    meta.append(el('span', 'th-name', t('theme:field.albumMine')), frame.select(['$albumOverride'],
      ['theme', ...ALBUM_MODES].map((m) => [m, t(`theme:album.${m}`)]), o.settings.get('theme.albumColour')));

    const warn = el('div', 'th-warn');
    warn.setAttribute('aria-live', 'polite');
    const scroll = el('div', 'ovl-scroll th-scroll');
    scroll.append(textureRows(draft, t, Object.keys(entry.images)), tokenRows(draft, t));
    const top = box.querySelector('.th-scroll')?.scrollTop || 0;
    box.replaceChildren(head, meta, warn, scroll);
    scroll.scrollTop = top;
    contrast();
  }
  function contrast() {
    const w = box.querySelector('.th-warn');
    if (!w || !draft) return;
    const list = contrastWarnings(resolveTheme(draft).tokens);
    w.replaceChildren(...(list.length ? [el('b', '', t('theme:contrast.title', { n: list.length }))] : [el('span', 'th-ok', t('theme:contrast.ok'))]),
      ...list.slice(0, 6).map((x) => el('div', '', t('theme:contrast.pair', { fg: x.fg, bg: x.bg, ratio: x.ratio }))));
  }

  /** The draft as an entry (its pictures come along), worn at once. */
  const preview = () => entry && o.preview({ ...entry, theme: draft, id: draft.id });
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
  }
  async function save() {
    clearTimeout(saveTimer);
    if (!draft || !entry || entry.starter) return;
    const json = serializeTheme(draft);
    const r = await o.bridge.theme?.save({ id: draft.id, json, images: entry.images });
    if (r && !r.ok) o.notes.show(t('theme:editor.notSaved') + ' ' + errorText(t, i18n.has, r.errors || []), 'error');
    const e = r && r.ok ? o.catalog.add(r) : null;
    if (e) { entry = e; if (o.settings.get('theme.id') !== e.id) o.settings.set('theme.id', e.id); }
  }
  /** A starter is copied before its first change. */
  async function ownCopy() {
    if (!entry || !entry.starter) return;
    const name = copyName(t(`theme:starter.${entry.id}`));
    draft = { ...clone(draft), id: freeId(entry.id + '-copy', o.catalog.ids()), name };
    entry = { ...entry, id: draft.id, starter: false };
    history.reset(draft);
    await save();
    render();
  }

  /** @param {{path: any[], value: any, live?: boolean}} a */
  async function edit(a) {
    if (!draft) return;
    const [head, ...rest] = a.path;
    if (head === '$albumOverride') return o.settings.set('theme.albumColour', a.value);
    await ownCopy();
    const next = clone(draft);
    if (head === 'textures' && rest[1] === 'kind') {
      next.textures = next.textures || {};
      const tx = a.value === 'image' ? { kind: 'image', src: Object.keys(entry?.images || {})[0] } : textureFor(a.value);
      if (tx) next.textures[rest[0]] = tx; else delete next.textures[rest[0]];
    } else {
      let node = next;
      for (const k of a.path.slice(0, -1)) node = node[k] = node[k] ?? {};
      node[a.path[a.path.length - 1]] = a.value;
    }
    const v = validateTheme(next, { images: Object.keys(entry?.images || {}) });
    frame.mark(a.path, v.ok);
    /* the change after a drag repeats the drag's last value: not a step of its own */
    if (!v.ok || JSON.stringify(next) === JSON.stringify(draft)) return;
    draft = next;
    history.push(draft, a.live ? JSON.stringify(a.path) : undefined);
    frame.sync(a.path, a.value);
    preview();
    scheduleSave();
    if (head === 'textures' || head === 'albumColour') render(); else { contrast(); frame.history(history.canUndo(), history.canRedo()); }
  }
  /** @param {'undo' | 'redo'} which */
  function step(which) {
    if (!history[which]()) return;
    draft = history.get();
    preview(); scheduleSave(); render();
  }

  const reg = commands.register;
  reg({ id: 'theme.close', labelKey: 'theme:editor.close', hidden: true, run: () => { void save(); frame.hide(); } });
  reg({ id: 'theme.edit', labelKey: 'theme:cmd.edit', hidden: true, run: edit });
  reg({ id: 'theme.undo', labelKey: 'theme:editor.undo', hidden: true, run: () => step('undo') });
  reg({ id: 'theme.redo', labelKey: 'theme:editor.redo', hidden: true, run: () => step('redo') });
  reg({ id: 'theme.duplicate', labelKey: 'theme:editor.duplicate', hidden: true, run: async () => {
    if (!entry) return;
    if (entry.starter) return ownCopy();
    draft = { ...clone(draft), id: freeId(draft.id, o.catalog.ids()), name: copyName(draft.name) };
    entry = { ...entry, id: draft.id };
    history.reset(draft);
    await save(); render();
  } });
  reg({ id: 'theme.delete', labelKey: 'theme:editor.delete', hidden: true, run: async () => {
    if (!entry || entry.starter) return;
    clearTimeout(saveTimer);
    await o.bridge.theme?.remove(entry.id);
    o.catalog.remove(entry.id);
    o.notes.show(t('theme:editor.deleted', { name: draft.name }), 'ok');
    await o.choose('holytron-rack');
    load(); render();
  } });

  return {
    root,
    open() { load(); frame.show(); render(); },
    /** the worn theme changed under the editor (a switch, an import) */
    refresh() { if (!root.hidden && (!entry || o.current()?.id !== entry.id)) { load(); render(); } },
    isOpen: () => !root.hidden,
    flush: save,
  };
}
