/* One visual on screen: a canvas that fills its host and draws the chosen style from the
   engine's analyser. Frames run only while it is on screen, the window is shown, music
   plays and the listener has not paused it (src/shared/visuals/styles.js); otherwise it
   holds one still frame and costs nothing. Reduced motion draws a few frames a second. */
import { bandEdges, readBands, holdPeaks, energy, styleOf, shouldAnimate, frameDue, createFpsMeter, heatTable, REDUCED_FPS } from '../../shared/visuals/index.js';
import { mirrored, bargraph, scope, circular } from './draw_a.js';
import { createSpectrogram, particles, artBars } from './draw_b.js';
import { createParticles, PARTICLE_COUNT } from './particles_n.js';
import { isShown, onShown } from './shown.js';

const BANDS = 48;
/* fallbacks for a face that has not worn a theme yet (the Holytron Rack's inks) */
const INK = { black: '#0a0a0c', amber: '#ffb43c', red: '#ff4a3c', white: '#e8ecf2', cyan: '#4fe3ff', grid: '#0f1418' };

/**
 * @typedef {object} VisualDeps
 * @property {any} engine
 * @property {() => string} style    the style to draw
 * @property {() => boolean} paused  frozen by the listener
 * @property {() => Record<string, string>} inks   the theme's face inks
 * @property {() => CanvasImageSource | null} art
 * @property {(n: {frames: number}) => void} [onFrame]
 */

/** @param {VisualDeps} o */
export function createVisual(o) {
  const cv = document.createElement('canvas');
  cv.className = 'vis-canvas';
  cv.setAttribute('aria-hidden', 'true');
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d', { alpha: false }));
  const spectro = createSpectrogram();
  const ps = createParticles(PARTICLE_COUNT, 11);
  const meter = createFpsMeter(2000);
  const bands = new Float32Array(BANDS), peaks = new Float32Array(BANDS);
  /** @type {Uint8Array} */ let freq = new Uint8Array(0);
  /** @type {Uint8Array} */ let wave = new Uint8Array(0);
  /** @type {Int32Array | null} */ let edges = null;
  let edgesKey = '', heatKey = '';
  let w = 0, h = 0, raf = 0, last = 0, drawn = 0, onScreen = false;
  /** @type {HTMLElement | null} */ let host = null;
  /** @type {IntersectionObserver | null} */ let io = null;
  /** @type {ResizeObserver | null} */ let ro = null;
  const offs = /** @type {Array<() => void>} */ ([]);

  const reduced = () => document.documentElement.classList.contains('a11y-reduce');
  const playing = () => o.engine.state() === 'playing';
  const live = () => shouldAnimate({ onScreen, pageVisible: isShown(), playing: playing(), paused: o.paused() });

  function read() {
    const an = o.engine.analysers?.an;
    if (!an) { bands.fill(0); return; }
    if (freq.length !== an.frequencyBinCount) { freq = new Uint8Array(an.frequencyBinCount); wave = new Uint8Array(an.fftSize); }
    const key = `${an.frequencyBinCount}/${an.context.sampleRate}`;
    if (key !== edgesKey) { edges = bandEdges(BANDS, { bins: an.frequencyBinCount, rate: an.context.sampleRate }); edgesKey = key; }
    an.getByteFrequencyData(freq);
    an.getByteTimeDomainData(wave);
    readBands(freq, /** @type {Int32Array} */ (edges), bands);
  }

  /** @param {number} now @param {boolean} advance  time moves (false: redraw the still frame) */
  function frame(now, advance) {
    if (!w || !h) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    if (advance) { read(); holdPeaks(peaks, bands, dt); }
    const P = o.inks() || {};
    const ink = { ...INK, ...pick(P) };
    const d = { bands, peaks, wave, freq, ink, art: o.art(), dt, level: energy(bands), beat: (bands[0] + bands[1] + bands[2] + bands[3]) / 4 };
    switch (styleOf(o.style())) {
      case 'bargraph': bargraph(g, w, h, d); break;
      case 'scope': scope(g, w, h, d); break;
      case 'spectrogram':
        if (heatKey !== (heatKey = `${ink.black}${ink.amber}${ink.red}`)) spectro.heat(heatTable(ink.black, ink.amber, ink.red), heatKey);
        spectro.draw(g, w, h, d, advance);
        break;
      case 'circular': circular(g, w, h, d); break;
      case 'particles': particles(g, w, h, d, ps, advance); break;
      case 'art-bars': artBars(g, w, h, d); break;
      default: mirrored(g, w, h, d);
    }
    drawn++;
    if (advance) { meter.tick(now); last = now; }
    o.onFrame?.({ frames: drawn });
  }

  /** @type {ReturnType<typeof setTimeout> | 0} */
  let wait = 0;
  function loop(/** @type {number} */ now) {
    raf = 0;
    if (!live()) { last = 0; meter.reset(); return; }
    if (frameDue(now, last, reduced())) frame(now, true);
    /* reduced motion sleeps between its few frames instead of waking every display frame */
    if (reduced()) wait = setTimeout(() => ((wait = 0), kick()), 1000 / REDUCED_FPS);
    else raf = requestAnimationFrame(loop);
  }
  /** Something changed: start the frames if they may run, else draw one still frame. */
  function kick() {
    if (!host) return;
    if (live()) { if (!raf && !wait) raf = requestAnimationFrame(loop); }
    else if (onScreen) frame(performance.now(), false);
  }
  function size() {
    if (!host) return;
    const r = host.getBoundingClientRect();
    /* one canvas pixel per CSS pixel: the visuals are soft shapes, and 1x keeps 60 fps on
       a software renderer at 1280 x 720 (B21's budget) */
    const nw = Math.max(1, Math.round(r.width)), nh = Math.max(1, Math.round(r.height));
    if (nw === w && nh === h) return;
    w = cv.width = nw; h = cv.height = nh;
    kick();
  }

  return {
    el: cv,
    /** @param {HTMLElement} el */
    mount(el) {
      host = el;
      el.appendChild(cv);
      io = new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); kick(); });
      io.observe(cv);
      ro = new ResizeObserver(size);
      ro.observe(el);
      const vis = () => kick();
      document.addEventListener('visibilitychange', vis);
      offs.push(() => document.removeEventListener('visibilitychange', vis));
      offs.push(o.engine.events.on('state', kick), onShown(kick));
      size();
    },
    resize: size,
    kick,
    dispose() {
      cancelAnimationFrame(raf); raf = 0;
      clearTimeout(wait); wait = 0;
      io?.disconnect(); ro?.disconnect();
      offs.splice(0).forEach((f) => f());
      cv.remove();
      host = null;
    },
    stats: () => ({ frames: drawn, fps: meter.fps(), running: !!(raf || wait), w, h, style: styleOf(o.style()) }),
  };
}

/** The inks a visual uses, from the face's palette (only defined ones, so fallbacks hold). @param {Record<string, string>} P */
function pick(P) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const k of ['black', 'amber', 'red', 'white', 'cyan', 'grid']) if (typeof P[k] === 'string') out[k] = P[k];
  return out;
}
