/* The face split into parts (B19): each layout panel that shows a piece of the rack
   (the transport, the amplifier, the analyser, the meters, the disc, the display, the
   scrubber) is a canvas of its own that copies that piece of the face's room after every
   frame. The face is still drawn once, in one room, so a knob turned in a part is the
   same knob everywhere; the pointer is mapped back into the room, so every button, knob
   and gesture works in a part as it does on the whole face. */
import { attachCanvasInput } from './input.js';

/** The parts, in the face's room coordinates (480 x 386). */
/** @type {Record<string, {x: number, y: number, w: number, h: number}>} */
export const PARTS = {
  rack: { x: 0, y: 0, w: 480, h: 386 },
  transport: { x: 0, y: 0, w: 480, h: 148 },
  eq: { x: 0, y: 148, w: 480, h: 136 },
  spectrum: { x: 0, y: 284, w: 480, h: 102 },
  meters: { x: 334, y: 160, w: 142, h: 118 },
  art: { x: 16, y: 30, w: 100, h: 100 },
  nowplaying: { x: 128, y: 18, w: 200, h: 58 },
  waveform: { x: 8, y: 360, w: 466, h: 22 },
};

/** @param {any} X  the face's scope (face/index.js) */
export function createViews(X) {
  /** @type {Set<{blit: () => void, need?: () => number}>} */
  const live = new Set();
  X.views = live;

  /**
   * A part of the face drawn into a host element; it fills the host and keeps its shape.
   * @param {string} part @param {HTMLElement} host
   */
  function view(part, host) {
    const P = PARTS[part] || PARTS.rack;
    const cv = document.createElement('canvas');
    cv.className = 'facepart';
    cv.dataset.part = part;
    cv.tabIndex = 0;
    host.appendChild(cv);
    const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
    /* where the part lands in the canvas, in CSS pixels: centred, as large as fits */
    let fit = { s: 1, ox: 0, oy: 0 };
    function size() {
      const r = host.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const s = Math.min(w / P.w, h / P.h);
      fit = { s, ox: (w - P.w * s) / 2, oy: (h - P.h * s) / 2 };
    }
    const ro = new ResizeObserver(size);
    ro.observe(host);
    size();
    /** @param {MouseEvent} ev */
    const map = (ev) => {
      const r = cv.getBoundingClientRect();
      return { x: P.x + (ev.clientX - r.left - fit.ox) / fit.s, y: P.y + (ev.clientY - r.top - fit.oy) / fit.s };
    };
    const off = attachCanvasInput(X, cv, map);
    const v = {
      /** device pixels per room unit this part is shown at (the face draws at the largest of these) */
      need: () => fit.s * (cv.width / Math.max(1, parseFloat(cv.style.width) || 1)),
      blit() {
        const src = X.cv, K = src.width / 480, dpr = cv.width / Math.max(1, parseFloat(cv.style.width) || 1);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = X.F.P.black;
        g.fillRect(0, 0, cv.width, cv.height);
        if (!K) return;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(src, P.x * K, P.y * K, P.w * K, P.h * K, fit.ox * dpr, fit.oy * dpr, P.w * fit.s * dpr, P.h * fit.s * dpr);
      },
    };
    live.add(v);
    return {
      canvas: cv,
      resize: size,
      dispose() { live.delete(v); ro.disconnect(); off(); cv.remove(); if (X.map === map) X.map = null; },
    };
  }
  return { view };
}
