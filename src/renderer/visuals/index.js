/* Visuals (B21): the layout panel 'visuals' and the commands that pick, step through and
   pause the visual. Theater (src/renderer/nowplaying/) draws one behind the card too.
   Words: nowplaying:visual.*; settings: nowplaying.visual, nowplaying.visualPaused. */
import { registerPanel } from '../layout/panels.js';
import { createVisual } from './visual.js';
import { STYLES, styleOf, nextStyle } from '../../shared/visuals/index.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, inks: () => Record<string, string>, art: () => CanvasImageSource | null,
 *   onArt: (f: () => void) => void}} o
 */
export function mountVisuals(o) {
  const { commands, settings, i18n } = o;
  loadCss();
  /** @type {Set<ReturnType<typeof createVisual>>} */
  const live = new Set();
  const kickAll = () => live.forEach((v) => v.kick());
  settings.subscribe('nowplaying', (k) => (k === 'nowplaying.visual' || k === 'nowplaying.visualPaused') && kickAll());
  settings.subscribe('theme', () => setTimeout(kickAll, 50));
  o.onArt(kickAll);

  /** A visual for any host (the panel, Theater). */
  function create() {
    const v = createVisual({
      engine: o.engine,
      style: () => settings.get('nowplaying.visual'),
      paused: () => !!settings.get('nowplaying.visualPaused'),
      inks: o.inks,
      art: o.art,
    });
    return {
      ...v,
      /** @param {HTMLElement} host */
      mount(host) { live.add(v); v.mount(host); },
      dispose() { live.delete(v); v.dispose(); },
    };
  }

  registerPanel('visuals', () => {
    const v = create();
    const box = document.createElement('div');
    box.className = 'vis';
    box.setAttribute('role', 'img');
    const label = () => box.setAttribute('aria-label', i18n.t('nowplaying:visual.aria', { name: i18n.t(`nowplaying:visual.style.${styleOf(settings.get('nowplaying.visual'))}`) }));
    const offs = [settings.subscribe('nowplaying', label), i18n.events.on('changed', label)];
    /* a click steps to the next visual, like the rack's STYLE button */
    box.addEventListener('click', () => void commands.run('visuals.next').catch(() => {}));
    return {
      mount(host) { host.appendChild(box); v.mount(box); label(); },
      resize: () => v.resize(),
      dispose() { offs.forEach((f) => f()); v.dispose(); box.remove(); },
    };
  });

  const set = (/** @type {string} */ s) => (settings.set('nowplaying.visual', styleOf(s)), styleOf(s));
  const reg = (/** @type {any} */ s) => commands.register({ icon: 'eq', labelKey: `nowplaying:cmd.${s.id.replace('.', '-')}`, ...s });
  reg({ id: 'visuals.next', keys: ['Shift+V'], run: () => set(nextStyle(settings.get('nowplaying.visual'))) });
  reg({ id: 'visuals.prev', run: () => set(nextStyle(settings.get('nowplaying.visual'), -1)) });
  reg({ id: 'visuals.style', hidden: true, run: (/** @type {unknown} */ s) => set(String(s)) });
  reg({
    id: 'visuals.pause',
    toggled: () => !!settings.get('nowplaying.visualPaused'),
    run: () => settings.set('nowplaying.visualPaused', !settings.get('nowplaying.visualPaused')),
  });
  for (const s of STYLES) reg({ id: `visuals.style-${s}`, labelKey: `nowplaying:visual.cmd.${s}`, toggled: () => styleOf(settings.get('nowplaying.visual')) === s, run: () => set(s) });

  return { create, hook: () => [...live].map((v) => v.stats()) };
}

function loadCss() {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./visuals.css', import.meta.url).href;
  document.head.append(l);
}
