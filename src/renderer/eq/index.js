/* Parametric EQ (B17), the app's side: the engine's EQ stage is made here and handed to
   the engine before its output opens; settings, the playing track and the output device
   switch profiles; the editor opens as an overlay (eq.editor) or sits in the layout's
   'peq' panel. README.md beside this file has the whole picture. */
import { createEq } from '../engine/eq/index.js';
import { registerEqCommands } from '../engine/eq/commands.js';
import { registerPanel } from '../layout/panels.js';
import { createEditor } from './editor.js';

/**
 * Call at module load (app.js does): the engine's output must open with the EQ in it.
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, bridge: any, ready: Promise<unknown>,
 *   face: () => any}} o
 */
export function mountEq(o) {
  const { settings, engine, i18n } = o;
  const eq = createEq({ settings, t: i18n.t });
  engine.setEq(eq);
  loadCss();
  /** @type {Set<ReturnType<typeof createEditor>>} */
  const live = new Set();
  /* drawn on change only: nothing runs while the EQ sits still */
  let queued = false;
  const redraw = () => {
    if (queued || !live.size) return;
    queued = true;
    requestAnimationFrame(() => ((queued = false), live.forEach((e) => e.render())));
  };
  eq.events.on('changed', redraw);
  settings.subscribe('eq', () => eq.sync('settings'));
  settings.subscribe('engine.device', (_k, v) => eq.setDevice(String(v || '')));
  engine.events.on('track', (/** @type {any} */ e) => eq.setTrack(e.track));

  /* the overlay */
  const ovl = document.createElement('div');
  ovl.className = 'ovl eq-ovl';
  ovl.hidden = true;
  const box = document.createElement('div');
  box.className = 'ovl-box eq-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  ovl.append(box);
  /** @type {ReturnType<typeof createEditor> | null} */
  let main = null;
  /** @type {Element | null} */
  let back = null;
  const close = () => {
    if (ovl.hidden) return;
    ovl.hidden = true;
    if (main) live.delete(main);
    /** @type {HTMLElement | null} */ (back)?.focus?.();
  };
  /** @param {string} [what] 'import' opens the import box */
  function open(what) {
    if (!main) {
      main = createEditor({ commands: o.commands, settings, eq, t: i18n.t });
      box.append(main.el);
      document.body.append(ovl);
    }
    box.setAttribute('aria-label', i18n.t('eq:editor.title'));
    if (ovl.hidden) back = document.activeElement;
    ovl.hidden = false;
    live.add(main);
    main.showImport(what === 'import');
    main.render();
    if (what !== 'import') main.focus();
  }
  // ui-only: a press outside the box closes it
  ovl.addEventListener('mousedown', (ev) => void (ev.target === ovl && o.commands.run('eq.close')));
  ovl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') ev.stopPropagation(), o.commands.run('eq.close');
  });

  registerPanel('peq', () => {
    const ed = createEditor({ commands: o.commands, settings, eq, t: i18n.t });
    return {
      mount: (host) => (host.append(ed.el), live.add(ed), ed.render()),
      resize: () => ed.render(),
      dispose: () => (live.delete(ed), ed.el.remove()),
    };
  });

  /* registered at once, so keys and the palette find them on their first look */
  registerEqCommands({
    commands: o.commands,
    settings,
    eq,
    say: (k, p) => o.face()?.say(k, p),
    setKnobs: (gains) => {
      const f = o.face();
      if (!f) return;
      gains.forEach((g, i) => (f.S.eq[i] = g));
      f.scope.kick();
    },
    openEditor: open,
    t: i18n.t,
  });
  o.commands.register({ id: 'eq.close', labelKey: 'eq:cmd.close', hidden: true, run: close });
  o.ready
    .then(async () => {
      eq.setDevice(engine.device?.() || '');
      await i18n.load(['eq']);
      eq.sync('words');
    })
    .catch((/** @type {any} */ e) => o.bridge.log?.('error', `eq: ${e?.stack || e}`));
  return {
    eq, open, close,
    isOpen: () => !ovl.hidden,
    /** @param {'band' | 'knob'} kind @param {number} i */
    handleAt: (kind, i) => main?.handleAt(kind, i) ?? null,
  };
}

function loadCss() {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./eq.css', import.meta.url).href;
  document.head.append(l);
}
