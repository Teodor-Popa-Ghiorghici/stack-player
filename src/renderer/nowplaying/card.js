/* The Now Playing card: the art on its disc, title, artist, album, the format badge, the
   lyrics beside or under, the queue one click away. The layout panel 'now-playing' and
   Theater both show one. Handlers only run commands (index.js); this file draws. */
import { panelFactory } from '../layout/panels.js';
import { drawDisc } from './disc.js';
import { discOf, badge } from '../../shared/nowplaying/index.js';
import { isShown, onShown } from '../visuals/shown.js';

/**
 * @typedef {object} CardDeps
 * @property {any} engine
 * @property {import('../../contracts/settings.js').Settings} settings
 * @property {import('../../contracts/commands.js').Commands} commands
 * @property {(k: string, p?: any) => string} t
 * @property {ReturnType<typeof import('./art.js').createArt>} art
 * @property {() => Record<string, string>} inks
 * @property {() => string | undefined} themeDisc
 * @property {{queueOpen: boolean}} ui
 * @property {boolean} [theater]
 */

/** @param {CardDeps} o */
export function createCard(o) {
  const { t, commands, settings, engine } = o;
  const root = el('section', 'np');
  root.setAttribute('aria-label', '');
  const main = el('div', 'np-main');
  const artBox = el('div', 'np-art');
  const cv = /** @type {HTMLCanvasElement} */ (el('canvas', 'np-disc'));
  cv.setAttribute('role', 'img');
  artBox.append(cv);
  const words = el('div', 'np-words');
  const title = el('h2', 'np-title'), artist = el('p', 'np-artist'), album = el('p', 'np-album');
  const fmt = el('span', 'np-badge');
  const tools = el('div', 'np-tools');
  const qBtn = /** @type {HTMLButtonElement} */ (el('button', 'np-qbtn'));
  const thBtn = /** @type {HTMLButtonElement} */ (el('button', 'np-thbtn'));
  tools.append(qBtn, thBtn);
  words.append(title, artist, album, fmt, tools);
  main.append(artBox, words);
  const lyr = el('div', 'np-lyrics'), queue = el('div', 'np-queue');
  queue.id = `np-queue-${Math.random().toString(36).slice(2, 8)}`;
  qBtn.setAttribute('aria-controls', queue.id);
  root.append(main, lyr, queue);

  qBtn.addEventListener('click', () => void commands.run('nowplaying.queue').catch(() => {}));
  thBtn.addEventListener('click', () => void commands.run('nowplaying.theater').catch(() => {}));
  cv.addEventListener('click', () => void commands.run('nowplaying.disc-next').catch(() => {}));

  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  let size = 0, raf = 0, onScreen = false, frames = 0;
  /** @type {any} */ let lyrPanel = null;
  /** @type {any} */ let qPanel = null;
  const offs = /** @type {Array<() => void>} */ ([]);
  const reduced = () => document.documentElement.classList.contains('a11y-reduce');
  const disc = () => discOf(settings.get('nowplaying.disc'), o.themeDisc());

  function draw() {
    if (!size) return;
    const cur = engine.current();
    const clock = cur ? engine.clock() : 0;
    const st = engine.state();
    drawDisc(g, size, { disc: disc(), art: o.art.get(), clock: reduced() ? 0 : clock, progress: cur?.duration ? clock / cur.duration : 0, engaged: !!cur && st !== 'idle' && st !== 'ended', inks: o.inks() });
    frames++;
  }
  const spins = () => onScreen && isShown() && engine.state() === 'playing' && disc() !== 'none';
  /** @type {ReturnType<typeof setTimeout> | 0} */
  let wait = 0;
  function loop() {
    raf = 0;
    draw();
    if (!spins()) return;
    /* reduced motion: the disc holds still; the tonearm and reels still follow, once a second */
    if (reduced()) wait = setTimeout(() => ((wait = 0), kick()), 1000);
    else raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf && !wait) raf = requestAnimationFrame(loop); };

  function text() {
    const cur = engine.current();
    root.setAttribute('aria-label', t('nowplaying:title'));
    title.textContent = cur ? cur.title || cur.name || t('nowplaying:untitled') : t('nowplaying:idle');
    artist.textContent = cur?.artist || '';
    album.textContent = cur?.album || '';
    const b = badge(cur);
    fmt.hidden = !b;
    fmt.classList.toggle('hires', !!b?.hires);
    if (b) fmt.textContent = b.bits && b.khz ? t('nowplaying:badge.full', b) : b.khz ? t('nowplaying:badge.rate', b) : t('nowplaying:badge.codec', b);
    cv.setAttribute('aria-label', t('nowplaying:art', { disc: t(`nowplaying:disc.${disc()}`) }));
    qBtn.textContent = t(o.ui.queueOpen ? 'nowplaying:queue.hide' : 'nowplaying:queue.show');
    qBtn.setAttribute('aria-expanded', String(o.ui.queueOpen));
    thBtn.textContent = t(o.theater ? 'nowplaying:theater.leave' : 'nowplaying:theater.enter');
  }

  function place() {
    const want = settings.get('nowplaying.lyrics');
    const r = root.getBoundingClientRect();
    const where = want === 'beside' || want === 'under' || want === 'off' ? want : r.width >= r.height * 1.2 && r.width >= 640 ? 'beside' : 'under';
    root.dataset.lyrics = where;
    if (where === 'off' && lyrPanel) { lyrPanel.dispose(); lyrPanel = null; }
    if (where !== 'off' && !lyrPanel) { const f = panelFactory('lyrics'); if (f) { lyrPanel = f(); lyrPanel.mount(lyr, rect(lyr)); } }
    queue.hidden = !o.ui.queueOpen;
    if (o.ui.queueOpen && !qPanel) { const f = panelFactory('queue'); if (f) { qPanel = f(); qPanel.mount(queue, rect(queue)); } }
    if (!o.ui.queueOpen && qPanel) { qPanel.dispose(); qPanel = null; }
    /* the disc: the art box's smaller side, at the screen's pixel density */
    const a = artBox.getBoundingClientRect();
    const s = Math.max(16, Math.floor(Math.min(a.width, a.height)));
    if (s !== size) {
      const dpr = Math.min(2, devicePixelRatio || 1);
      size = s;
      cv.width = cv.height = Math.round(s * dpr);
      cv.style.width = cv.style.height = `${s}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    lyrPanel?.resize(rect(lyr));
    qPanel?.resize(rect(queue));
    draw();
  }

  const refresh = () => (text(), place(), kick());
  return {
    root,
    /** @param {HTMLElement} host */
    mount(host) {
      host.appendChild(root);
      const io = new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); kick(); });
      io.observe(root);
      const ro = new ResizeObserver(() => place());
      ro.observe(root);
      const vis = () => kick();
      document.addEventListener('visibilitychange', vis);
      offs.push(() => io.disconnect(), () => ro.disconnect(), () => document.removeEventListener('visibilitychange', vis));
      offs.push(engine.events.on('track', refresh), engine.events.on('state', kick), engine.events.on('seeked', kick), onShown(kick));
      offs.push(o.art.on(kick), settings.subscribe('nowplaying', refresh), settings.subscribe('theme', () => setTimeout(refresh, 50)));
      refresh();
    },
    refresh,
    resize: place,
    frames: () => frames,
    spinning: () => !!(raf || wait) && spins(),
    disc,
    dispose() {
      cancelAnimationFrame(raf); raf = 0;
      clearTimeout(wait); wait = 0;
      offs.splice(0).forEach((f) => f());
      lyrPanel?.dispose(); qPanel?.dispose(); lyrPanel = qPanel = null;
      root.remove();
    },
  };
}

/** @param {HTMLElement} e */
const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
/** @param {string} tag @param {string} cls */
function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}
