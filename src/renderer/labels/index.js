/* Languages and personal labels (B14). Picks the language at start and on request
   (no restart: the face redraws in it, the rest of the screen is relabelled in place),
   keeps <html lang dir> in step for right-to-left languages, and lets the user rename
   any word: right-click a label or button > Rename; Reset puts the original back.
   Renamed words live in labels.json and win in every language. */
import { createTracker } from './tracker.js';
import { createLabelStore } from './store.js';
import { createLabelsView } from './view.js';
import { listLanguages, pickLanguage, dirOf } from '../../shared/i18n/languages.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, bridge: import('../bridge.js').Bridge,
 *   ready: Promise<unknown>}} o
 */
export function mountLabels(o) {
  const { commands, settings, i18n } = o;
  const t = i18n.t;
  const tracker = createTracker(t);
  i18n.setTracker?.(tracker.note);
  const store = createLabelStore({
    i18n,
    bridge: /** @type {any} */ (o.bridge).labels,
    log: (lvl, msg) => o.bridge.log(lvl, msg),
  });
  const view = createLabelsView({
    host: document.body,
    t,
    run: (id, args) => void commands.run(id, args).catch((e) => o.bridge.log('warn', `${id}: ${e}`)),
  });
  const pseudo = () => !!o.bridge.testMode || !!settings.get('labels.pseudo');
  /** @type {Array<() => void>} */
  const after = [];
  /* the last place the menu was opened, so Rename opens beside it */
  let at = { x: 0, y: 0 };

  /* the after-steps (library rows redrawn) run only on a real change of words, never at
     start, where a redraw would move rows under a click */
  /** @param {boolean} [changed] */
  function relabel(changed) {
    const lang = i18n.lang();
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
    tracker.relabel(document.body);
    document.title = t('app:title');
    if (changed) for (const f of after) f();
  }
  i18n.events.on('changed', () => relabel(true));

  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'> & {label?: string}} spec */
  const reg = ({ label, ...spec }) =>
    commands.register({ labelKey: label || `labels:cmd.${spec.id.slice(7)}`, ...spec });
  reg({ id: 'labels.language', icon: 'language', run: () => view.languages({ langs: listLanguages({ pseudo: pseudo() }), current: i18n.lang() }) });
  reg({
    id: 'labels.set-language',
    hidden: true,
    run: async (code) => {
      const lang = pickLanguage(String(code), { pseudo: pseudo() });
      view.close();
      settings.set('app.lang', lang);
      await i18n.setLang(lang);
    },
  });
  for (const l of listLanguages())
    reg({ id: `labels.lang-${l.code}`, label: `labels:lang.${l.code}`, run: () => commands.run('labels.set-language', l.code) });
  reg({
    id: 'labels.menu',
    hidden: true,
    run: (a) => {
      at = { x: a.x, y: a.y };
      view.menu({ key: a.key, x: a.x, y: a.y, renamed: store.has(a.key) });
    },
  });
  reg({
    id: 'labels.rename',
    hidden: true,
    run: (a) => view.rename({ key: a.key, current: t(a.key), original: i18n.original?.(a.key) ?? t(a.key), x: a.x ?? at.x, y: a.y ?? at.y }),
  });
  reg({ id: 'labels.set', hidden: true, run: async (a) => (view.close(), store.rename(a.key, a.name)) });
  reg({ id: 'labels.reset', hidden: true, run: async (key) => (view.close(), store.reset(key)) });
  reg({ id: 'labels.reset-all', icon: 'reset', run: async () => (view.close(), store.resetAll()) });
  reg({ id: 'labels.close', hidden: true, run: () => view.close() });

  /* right-click on any word the app wrote: the labels menu instead of nothing */
  addEventListener(
    'contextmenu',
    (ev) => {
      const key = tracker.keyAt(/** @type {Element} */ (ev.target));
      if (!key) return;
      ev.preventDefault();
      ev.stopPropagation();
      void commands.run('labels.menu', { key, x: ev.clientX, y: ev.clientY });
    },
    true,
  );
  // ui-only: a click outside an open menu closes it
  addEventListener('mousedown', (ev) => view.isOpen() && !(/** @type {Element} */ (ev.target).closest('.lbl-menu')) && view.close(), true);

  const loaded = o.ready
    .then(() => i18n.load(['labels']))
    .then(() => store.load())
    .then(() => relabel(false));

  return {
    store,
    loaded,
    relabel,
    /** Another area's own relabel step (the face's chin), run after each change. @param {() => void} f */
    after: (f) => void after.push(f),
  };
}
