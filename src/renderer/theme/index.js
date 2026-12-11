/* Themes (B18): the catalog, wearing one, switching, importing (drop, Open with, the
   dialog), exporting, and the editor. Every action is a command; handlers only run them.
   Mounted from app.js once the face exists. */
import { loadCatalog } from './catalog.js';
import { createApplier } from './apply.js';
import { createArtBackground } from './art-bg.js';
import { createNotes, errorText } from './notes.js';
import { createThemeEditor } from './editor.js';
import { shellEvents, opened } from '../shell/index.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, bridge: import('../bridge.js').Bridge, engine: any,
 *   face: () => any, ready: Promise<unknown>}} o
 */
export async function mountTheme(o) {
  const { commands, settings, i18n, bridge } = o;
  await o.ready;
  await i18n.load(['theme']);
  const catalog = await loadCatalog({ bridge, log: bridge.log });
  const art = createArtBackground({ face: o.face, engine: o.engine });
  const applier = createApplier({ face: o.face, albumOverride: () => settings.get('theme.albumColour'), onArt: art.enable });
  const notes = createNotes();
  const last = { ms: 0, id: '' };

  /** Wear a theme by id (an unknown id falls back to the Holytron Rack). @param {string} id */
  async function wear(id) {
    const e = catalog.get(id) || catalog.get('holytron-rack') || catalog.list()[0];
    if (!e) return null;
    const r = await applier.apply(e);
    last.ms = r.ms; last.id = e.id;
    bridge.log('debug', 'theme applied', { id: e.id, ms: Math.round(r.ms) });
    return e;
  }
  const current = () => catalog.get(last.id) || catalog.get(settings.get('theme.id'));
  /* a choice made here is worn here, and awaited; the subscription below wears changes
     made elsewhere (the editor's saved copy, the album override) */
  let choosing = '';
  /** @param {string} id */
  const choose = async (id) => {
    if (!catalog.has(id)) throw new Error(`no theme ${id}`);
    choosing = id;
    try {
      if (settings.get('theme.id') !== id) settings.set('theme.id', id);
      await wear(id);
    } finally { choosing = ''; }
    editor.refresh();
  };
  settings.subscribe('theme', (k, v) => {
    if (k === 'theme.id' && v === choosing) return;
    if (k === 'theme.id' || k === 'theme.albumColour') void wear(settings.get('theme.id')).then(() => editor.refresh());
  });

  /** @param {import('../bridge.js').ThemeResult | null} r @param {string} [from] */
  async function installed(r, from) {
    if (!r) return null;
    if (!r.ok) { notes.show(i18n.t('theme:import.refused') + (from ? ` (${from})` : '') + ' ' + errorText(i18n.t, i18n.has, r.errors || []), 'error'); return null; }
    const e = catalog.add(r);
    if (!e) { notes.show(i18n.t('theme:import.refused') + (from ? ` (${from})` : ''), 'error'); return null; }
    await choose(e.id);
    notes.show(i18n.t('theme:import.done', { name: e.theme.name }), 'ok');
    editor.refresh();
    return e.id;
  }

  const editor = createThemeEditor({ commands, settings, i18n, bridge, catalog, wear, choose, current, notes, installed, preview: (/** @type {any} */ e) => applier.apply(e) });
  const reg = commands.register;
  reg({ id: 'dialog.theme', labelKey: 'theme:cmd.editor', icon: 'palette', keys: ['Ctrl+Shift+T'], run: () => editor.open() });
  reg({ id: 'theme.set', labelKey: 'theme:cmd.set', hidden: true, run: (id) => choose(String(id)) });
  reg({ id: 'theme.next', labelKey: 'theme:cmd.next', icon: 'palette', run: () => {
    const l = catalog.list(), i = l.findIndex((e) => e.id === last.id);
    return choose(l[(i + 1) % l.length].id);
  } });
  reg({ id: 'theme.import', labelKey: 'theme:cmd.import', icon: 'palette', run: async () => installed((await bridge.theme?.importDialog(i18n.t('theme:file'))) ?? null) });
  reg({ id: 'theme.export', labelKey: 'theme:cmd.export', icon: 'palette', run: async () => {
    await editor.flush();
    const e = current();
    if (!e || !bridge.theme) return null;
    const path = await bridge.theme.exportTheme({ id: e.id, json: e.json, images: e.images, label: i18n.t('theme:file') });
    if (path) notes.show(i18n.t('theme:export.done', { name: e.theme.name, path }), 'ok');
    return path;
  } });
  /* args: File[] from a drop, or paths from Open with */
  reg({ id: 'theme.install-files', labelKey: 'theme:cmd.import', hidden: true, run: async (files) => {
    for (const f of /** @type {File[]} */ (files || []))
      await installed((await bridge.theme?.install(new Uint8Array(await f.arrayBuffer())).catch(unreadable)) ?? null, f.name);
  } });
  reg({ id: 'theme.install-paths', labelKey: 'theme:cmd.import', hidden: true, run: async (paths) => {
    for (const p of /** @type {string[]} */ (paths || []))
      await installed((await bridge.theme?.installPath(p).catch(unreadable)) ?? null, p.split(/[\\/]/).pop());
  } });

  /* a .stacktheme dropped anywhere is a theme, not music: take it before the face does */
  /* a file that vanished or cannot be read is one refused theme, never a stop */
  const unreadable = () => ({ ok: false, errors: [{ code: 'unreadable', path: '' }] });
  /** Themes in a drop; a drop of themes only is taken whole, music beside them goes on to the face. @param {DragEvent} ev */
  const themesIn = (ev) => {
    const all = [...(ev.dataTransfer?.files || [])], files = all.filter((f) => /\.stacktheme$/i.test(f.name));
    if (files.length && files.length === all.length) { ev.preventDefault(); ev.stopPropagation(); }
    return files.length ? files : null;
  };
  window.addEventListener('drop', (ev) => {
    const files = themesIn(ev);
    if (files) commands.run('theme.install-files', files);
  }, true);
  shellEvents.on('themes', (e) => commands.run('theme.install-paths', e.paths));
  await wear(settings.get('theme.id'));
  if (opened.themes.length) await commands.run('theme.install-paths', opened.themes.splice(0)).catch((e) => bridge.log('error', `theme open: ${e}`));
  return { catalog, wear, choose, current, last, editor, faceInks: () => ({ ...(o.face()?.P || {}) }) };
}
