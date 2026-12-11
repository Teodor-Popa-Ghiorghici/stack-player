/* The layout area (B19): where the panels go and what every button does. Mounted from
   app.js once the face exists. Wears the layout from layout.json (Hi-Fi Rack at first),
   draws its toolbars, routes the face's own buttons through it, and hands edit mode
   (src/renderer/editmode/) the store and the commands. */
import { createLayoutStore } from './store.js';
import { createToolbars } from './toolbar.js';
import { createRenderer } from './render.js';
import { registerBuiltInPanels } from './panels.js';
import { registerLayoutCommands } from './commands.js';
import { pressOf } from '../../shared/layout/edits.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, i18n: import('../../contracts/i18n.js').I18n,
 *   settings: import('../../contracts/settings.js').Settings, bridge: import('../bridge.js').Bridge, engine: any,
 *   stack: () => any, ready: Promise<unknown>,
 *   keys?: {file: () => unknown, wear: (file: any) => Promise<void>},
 *   editmode: (api: any) => {editing: () => boolean, setEditing: (on: boolean) => void, select: (id: string | null) => void, note: (key: string, p?: any) => void}}} o
 */
export async function mountLayout(o) {
  const { commands, i18n, bridge } = o;
  await o.ready;
  await i18n.load(['layout']);
  const stack = o.stack();
  const face = stack.face;
  const app = /** @type {HTMLElement} */ (document.getElementById('app'));
  const store = createLayoutStore({ io: bridge.layout, log: (lvl, msg) => bridge.log(lvl, msg) });
  const bars = createToolbars({ t: i18n.t, overlay: () => i18n.overlay?.() || {}, commands });
  const libRoot = () => stack.lib?.root || null;
  registerBuiltInPanels({ face, libRoot, home: app, engine: o.engine, t: i18n.t, commands });
  const view = createRenderer({ app, face, libRoot, bars, t: i18n.t, commands });

  /* the face's own buttons do what the layout says (a moved-away one is not drawn at all) */
  face.route({
    press: (/** @type {string} */ id) => {
      const b = store.current().buttons[id];
      if (!b || !b.slot) return null;
      const seq = pressOf(b);
      return seq.length === 1 && b.cmd === seq[0] && !ui.editing() ? { id: b.cmd } : { id: 'layout.press', args: id };
    },
    alt: (/** @type {string} */ id) => {
      const b = store.current().buttons[id];
      return b && (b.alt || ui.editing()) ? { id: 'layout.alt', args: { id } } : null;
    },
  });

  const api = { store, view, face, bars, app, commands, i18n, t: i18n.t, bridge };
  const ui = o.editmode(api);
  registerLayoutCommands({
    commands,
    store,
    ui,
    profile: {
      now: () => ({ theme: String(o.settings.get('theme.id')), keys: o.keys?.file() }),
      wear: async (p) => {
        await commands.run('theme.set', p.theme).catch(() => {});
        if (p.keys && o.keys) await o.keys.wear(p.keys);
      },
    },
    playQueueAt: async (i) => {
      const ids = o.engine.queue.list().map((/** @type {any} */ t) => t.id);
      const at = new Map(face.S.list.map((/** @type {any} */ d, /** @type {number} */ k) => [d.id, k]));
      const order = ids.map((/** @type {string} */ id) => at.get(id)).filter((/** @type {any} */ k) => k != null);
      const k = at.get(ids[i]);
      if (k != null) await commands.run('face.play-disc', { i: k, order });
    },
  });

  store.events.on('changed', () => view.render(store.current()));
  /* a new language or a renamed word: the toolbars are drawn again in it */
  i18n.events.on('changed', () => view.render(store.current()));
  /* lit buttons follow their commands */
  commands.events.on('ran', (e) => {
    bars.refresh(app);
    /* outside the rack the face and the library show side by side: a tab switch (the Tab key) must not hide either */
    if (!view.rackMode() && /^face\.(tab|show-)/.test(e.id)) {
      face.show('player');
      const lib = libRoot();
      if (lib && lib.parentElement !== app) lib.style.display = '';
    }
  });
  await store.load();
  return api;
}
