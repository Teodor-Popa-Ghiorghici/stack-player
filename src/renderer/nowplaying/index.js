/* Now playing (B21): the layout panel 'now-playing', Theater, the disc styles, and the
   commands for them. Registered at import, so the layout finds the panel before its
   first render. Words: locales/<lang>/nowplaying.json; settings: nowplaying.*. */
import { registerPanel } from '../layout/panels.js';
import { createCard } from './card.js';
import { createTheater } from './theater.js';
import { DISCS, nextDisc } from '../../shared/nowplaying/index.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, engine: any, art: ReturnType<typeof import('./art.js').createArt>,
 *   inks: () => Record<string, string>, themeDisc: () => string | undefined, visual: () => any}} o
 */
export function mountNowPlaying(o) {
  const { commands, settings, i18n, engine } = o;
  loadCss();
  const ui = { queueOpen: false };
  /** @type {Set<ReturnType<typeof createCard>>} */
  const live = new Set();
  const cardDeps = { engine, settings, commands, t: i18n.t, art: o.art, inks: o.inks, themeDisc: o.themeDisc, ui };
  const theater = createTheater({ card: cardDeps, visual: o.visual, settings, commands, t: i18n.t });
  const refreshAll = () => (live.forEach((c) => c.refresh()), theater.refresh());
  i18n.events.on('changed', refreshAll);

  registerPanel('now-playing', () => {
    const c = createCard(cardDeps);
    return {
      mount: (host) => (live.add(c), c.mount(host)),
      resize: () => c.resize(),
      dispose: () => (live.delete(c), c.dispose()),
    };
  });

  const reg = (/** @type {any} */ s) => commands.register({ icon: 'disc', labelKey: `nowplaying:cmd.${s.id.split('.')[1]}`, ...s });
  reg({ id: 'nowplaying.show', run: () => (document.querySelector('[data-panel="now-playing"]') ? undefined : commands.run('layout.preset', 'now-playing')) });
  reg({ id: 'nowplaying.theater', keys: ['Ctrl+Shift+F'], toggled: () => theater.isOpen(), run: () => theater.toggle() });
  reg({ id: 'nowplaying.theater-leave', hidden: true, enabled: () => theater.isOpen(), run: () => theater.close() });
  reg({ id: 'nowplaying.queue', icon: 'list', toggled: () => ui.queueOpen, run: () => ((ui.queueOpen = !ui.queueOpen), refreshAll(), ui.queueOpen) });
  const setDisc = (/** @type {string} */ d) => (settings.set('nowplaying.disc', d), d);
  reg({ id: 'nowplaying.disc-next', run: () => setDisc(nextDisc([...live][0]?.disc() ?? theater.card()?.disc() ?? 'cd')) });
  reg({ id: 'nowplaying.disc', hidden: true, run: (/** @type {unknown} */ d) => setDisc(DISCS.includes(/** @type {any} */ (d)) || d === 'theme' ? String(d) : 'theme') });
  for (const d of [...DISCS, 'theme'])
    reg({ id: `nowplaying.disc-${d}`, labelKey: `nowplaying:disc.cmd.${d}`, toggled: () => settings.get('nowplaying.disc') === d, run: () => setDisc(d) });
  reg({
    id: 'nowplaying.lyrics-place',
    run: () => {
      const order = ['auto', 'beside', 'under', 'off'];
      const v = order[(order.indexOf(settings.get('nowplaying.lyrics')) + 1) % order.length];
      settings.set('nowplaying.lyrics', v);
      return v;
    },
  });

  const hook = () => ({
    theater: theater.isOpen(),
    queueOpen: ui.queueOpen,
    cards: [...live, theater.card()].filter((c) => !!c).map((/** @type {any} */ c) => ({ disc: c.disc(), frames: c.frames(), spinning: c.spinning() })),
  });
  return { theater, hook };
}

function loadCss() {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./nowplaying.css', import.meta.url).href;
  document.head.append(l);
}
