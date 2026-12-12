/* Theater: the whole window (and the whole screen, unless the listener said no) for the
   music: the visual behind, the Now Playing card in front, Escape to leave. Nothing of
   it exists while it is closed. */
import { createCard } from './card.js';

/**
 * @param {{card: Omit<import('./card.js').CardDeps, 'theater'>, visual: () => any,
 *   settings: import('../../contracts/settings.js').Settings, commands: import('../../contracts/commands.js').Commands,
 *   t: (k: string, p?: any) => string}} o
 */
export function createTheater(o) {
  /** @type {{box: HTMLElement, card: ReturnType<typeof createCard>, vis: any, prevFocus: Element | null} | null} */
  let cur = null;

  function open() {
    if (cur) return;
    const box = document.createElement('div');
    box.className = 'np-theater';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.tabIndex = -1;
    box.setAttribute('aria-label', o.t('nowplaying:theater.title'));
    const back = document.createElement('div');
    back.className = 'np-theater-vis';
    const front = document.createElement('div');
    front.className = 'np-theater-card';
    box.append(back, front);
    /* Escape belongs to Theater while it is open (the library's Escape is under it) */
    box.addEventListener('keydown', (ev) => ev.key === 'Escape' && (ev.stopPropagation(), void o.commands.run('nowplaying.theater-leave').catch(() => {})));
    document.body.appendChild(box);
    const vis = o.visual();
    vis.mount(back);
    const card = createCard({ ...o.card, theater: true });
    card.mount(front);
    cur = { box, card, vis, prevFocus: document.activeElement };
    /** @type {HTMLElement | null} */ (box.querySelector('.np-thbtn'))?.focus();
    if (o.settings.get('nowplaying.theaterFullscreen') && !document.fullscreenElement)
      document.documentElement.requestFullscreen?.().then(() => {
        /* Escape in full screen is Chromium's: it leaves full screen, and Theater with it */
        const left = () => { if (!document.fullscreenElement) { document.removeEventListener('fullscreenchange', left); close(); } };
        document.addEventListener('fullscreenchange', left);
      }).catch(() => {});
  }
  function close() {
    if (!cur) return;
    const c = cur;
    cur = null;
    c.vis.dispose();
    c.card.dispose();
    c.box.remove();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    /** @type {HTMLElement | null} */ (c.prevFocus)?.focus?.();
  }
  return {
    open, close,
    toggle: () => (cur ? close() : open()),
    isOpen: () => !!cur,
    card: () => cur?.card ?? null,
    refresh: () => cur?.card.refresh(),
  };
}
