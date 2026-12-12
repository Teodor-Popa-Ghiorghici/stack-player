/* The lyrics panel (layout panel 'lyrics'). The lit line is computed from engine.clock()
   by the B06 picker on every animation frame, and frames run only while the panel is on
   screen and the song plays; a pause, seek or offset change draws one frame. Handlers only
   run commands (index.js); this file draws. */
import { pickLine } from '../../shared/lyrics/index.js';
import { createLines } from './lines.js';
import { estimateLine, isDuet } from './model.js';

/**
 * @typedef {object} PanelDeps
 * @property {ReturnType<typeof import('./controller.js').createLyrics>} lyrics
 * @property {any} engine
 * @property {import('../../contracts/settings.js').Settings} settings
 * @property {import('../../contracts/commands.js').Commands} commands
 * @property {(k: string, p?: any) => string} t
 * @property {{follow: ReturnType<typeof import('./model.js').createFollow>, anchor: number, frames: number, shown: any}} ui
 */

const KEYS = /** @type {Record<string, number>} */ ({ ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 });

/** @param {PanelDeps} o */
export function createPanel(o) {
  const { t, commands, ui } = o;
  const root = document.createElement('section');
  root.className = 'lyr';
  root.setAttribute('aria-labelledby', 'lyr-title');
  const bar = el('header', 'lyr-bar');
  const title = el('h2', 'lyr-title');
  title.id = 'lyr-title';
  const badge = el('span', 'lyr-badge');
  badge.setAttribute('role', 'status');
  const now = /** @type {HTMLButtonElement} */ (el('button', 'lyr-now'));
  now.hidden = true;
  bar.append(title, badge, now);
  const view = el('div', 'lyr-view');
  view.tabIndex = 0;
  const strip = el('div', 'lyr-strip');
  const dots = el('div', 'lyr-dots');
  dots.append(el('i', ''), el('i', ''), el('i', ''));
  const empty = el('p', 'lyr-empty');
  view.append(strip, dots, empty);
  const foot = el('footer', 'lyr-foot');
  const label = el('label', 'lyr-off');
  const offName = el('span', '');
  const slider = /** @type {HTMLInputElement} */ (el('input', ''));
  Object.assign(slider, { type: 'range', min: '-5', max: '5', step: '0.05' });
  const offVal = el('output', 'lyr-off-val');
  label.append(offName, slider);
  const trBtn = /** @type {HTMLButtonElement} */ (el('button', 'lyr-trbtn'));
  foot.append(label, offVal, trBtn);
  root.append(bar, view, foot);

  const lines = createLines(strip);
  let raf = 0;
  let alive = false;
  let height = 0;
  /** @type {any} */
  let doc = null;

  /* handlers: each only turns the event into a command */
  view.addEventListener('wheel', (ev) => (ev.preventDefault(), void commands.run('lyrics.scroll', ev.deltaY / 40).catch(() => {})), { passive: false });
  /* arrows scroll; Enter plays from the line at the anchor (the cued line while scrolled) */
  view.addEventListener('keydown', (ev) => (KEYS[ev.key] || ev.key === 'Enter') && (ev.preventDefault(), void commands.run(ev.key === 'Enter' ? 'lyrics.seek-line' : 'lyrics.scroll', KEYS[ev.key] ?? Math.round(ui.anchor)).catch(() => {})));
  strip.addEventListener('click', (ev) => void commands.run('lyrics.seek-line', lineOf(ev.target)).catch(() => {}));
  now.addEventListener('click', () => void commands.run('lyrics.back').catch(() => {}));
  slider.addEventListener('input', () => void commands.run('lyrics.offset', Number(slider.value)).catch(() => {}));
  trBtn.addEventListener('click', () => void commands.run('lyrics.translation').catch(() => {}));

  function words() {
    title.textContent = t('lyrics:title');
    now.textContent = t('lyrics:now');
    offName.textContent = t('lyrics:offset.label');
    slider.title = t('lyrics:offset.hint');
    trBtn.textContent = t('lyrics:translation');
    stateWords();
  }
  function stateWords() {
    const c = o.lyrics.get();
    root.dataset.state = c.idle ? 'idle' : c.state;
    badge.textContent = c.idle ? '' : t(`lyrics:state.${c.state}`);
    badge.title = c.source !== 'none' ? t(`lyrics:source.${c.source}`) : '';
    empty.textContent = c.state === 'none' ? t(c.idle ? 'lyrics:empty.idle' : 'lyrics:empty.none') : c.state === 'loading' ? t('lyrics:empty.loading') : '';
    slider.value = String(c.offset);
    offVal.textContent = t('lyrics:offset.value', { sign: c.offset > 0 ? '+' : '', s: c.offset });
    slider.disabled = c.state !== 'synced';
    trBtn.hidden = !c.doc.lines.some((/** @type {any} */ l) => l.tr);
    trBtn.setAttribute('aria-pressed', String(!!o.settings.get('lyrics.translation')));
  }

  /** New doc (or translation/alignment change): lines are made again. */
  function reset() {
    const c = o.lyrics.get();
    doc = c.doc;
    root.dataset.align = String(o.settings.get('lyrics.align'));
    lines.reset(doc.lines, { duet: isDuet(doc), translation: !!o.settings.get('lyrics.translation') });
    ui.shown = { index: -2, active: false, gap: false, pos: 0 };
    stateWords();
    kick();
  }

  function frame() {
    const c = o.lyrics.get();
    const following = ui.follow.on(performance.now());
    now.hidden = following || c.state === 'none' || c.state === 'loading';
    if (c.state !== 'synced' && c.state !== 'unsynced') return;
    const pos = o.engine.clock();
    if (c.state === 'unsynced') {
      if (following) ui.anchor = o.settings.get('lyrics.estimate') ? Math.round(estimateLine(pos, length(), doc.lines.length) * 20) / 20 : ui.anchor;
      lines.place(ui.anchor, height);
      ui.shown = { index: -1, active: false, gap: false, pos };
      return;
    }
    const p = pickLine(doc, pos, c.offset, { length: length() });
    if (following) ui.anchor = Math.max(0, p.index);
    lines.place(ui.anchor, height);
    lines.mark(p.index, p.active);
    lines.cue(following ? -1 : Math.round(ui.anchor));
    if (p.active) lines.fill(p.index, p.words);
    dots.classList.toggle('on', p.gap);
    if (p.gap) dots.style.setProperty('--g', (Math.round(p.gapProgress * 100) / 100).toString());
    ui.shown = { index: p.index, active: p.active, gap: p.gap, pos };
  }

  const length = () => o.engine.duration?.() || o.lyrics.get().track?.duration || Infinity;
  const playing = () => o.engine.state() === 'playing';
  let lastTick = -1e9;
  /** @param {number} ts */
  function tick(ts) {
    raf = 0;
    if (!alive) return;
    /* B23: the word fill is drawn 30 times a second while playing, not 60: it is the panel's
       whole cost (about 10 % of a core at 60 in the software-drawn cloud run) and the eye
       cannot tell; every other frame (a seek, a scroll, a pause) is drawn at once */
    if (playing() && ts - lastTick < 24 && !document.hidden) {
      raf = requestAnimationFrame(tick);
      return;
    }
    lastTick = ts;
    ui.frames++;
    frame();
    root.classList.toggle('playing', playing());
    if (playing() && !document.hidden) raf = requestAnimationFrame(tick);
  }
  /** One frame now; more only while playing. */
  function kick() {
    if (alive && !raf && !document.hidden) raf = requestAnimationFrame(tick);
  }

  const offs = [
    o.lyrics.events.on('changed', (e) => (e.why === 'offset' ? stateWords() : reset())),
    o.engine.events.on('state', kick),
    o.engine.events.on('seeked', kick),
    o.settings.subscribe('lyrics.translation', reset),
    o.settings.subscribe('lyrics.align', reset),
    o.settings.subscribe('lyrics.estimate', kick),
  ];
  const onVis = () => kick();

  return {
    kick,
    words,
    /** @param {HTMLElement} host @param {{h: number}} rect */
    mount(host, rect) {
      alive = true;
      height = rect.h - 80;
      host.append(root);
      document.addEventListener('visibilitychange', onVis);
      words();
      reset();
      height = view.clientHeight || height;
    },
    /** @param {{h: number}} rect */
    resize(rect) {
      height = view.clientHeight || rect.h - 80;
      kick();
    },
    dispose() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      offs.forEach((f) => /** @type {any} */ (f)?.());
      document.removeEventListener('visibilitychange', onVis);
      root.remove();
    },
    lit: () => lines.lit(),
    rendered: () => lines.els.size,
    root,
  };
}

/** @param {string} tag @param {string} cls */
function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

/** @param {EventTarget | null} target */
function lineOf(target) {
  const b = /** @type {HTMLElement | null} */ (target instanceof Element ? target.closest('.lyr-line') : null);
  return b ? Number(b.dataset.i) : -1;
}
