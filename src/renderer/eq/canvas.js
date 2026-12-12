/* The curve: grid, the profile's curve, the knobs' curve, the sum (preamp in), and a
   handle per band. Drag a handle for frequency and gain, the wheel over it for Q,
   double-click for a new band, Delete for the selected one. A drag runs eq.band-set or
   eq.knob for every move, so the sound follows the hand. */
import { curve } from '../../shared/dsp/biquad.js';
import { knobBands } from '../engine/eq/model.js';
import { axes, handles, hit, dragBand, wheelQ, rangeFor, roundFreq, roundGain, freqLabel, FMIN, FMAX } from './geom.js';

const GRID_F = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, eq: import('../engine/eq/index.js').Eq,
 *   t: (k: string, p?: Record<string, any>) => string}} o
 */
export function createCurve(o) {
  const { commands, eq } = o;
  const cv = document.createElement('canvas');
  cv.className = 'eq-cv';
  cv.tabIndex = 0;
  cv.setAttribute('role', 'img');
  /** @type {import('./geom.js').Handle | null} */
  let sel = null;
  let dragging = false;
  /** @type {ReturnType<typeof axes>} */
  let ax = axes(1, 1);
  /** @type {import('./geom.js').Handle[]} */
  let hs = [];

  const bands = () => eq.active().profile?.bands || [];
  const knobs = () => (eq.knobsOn() ? eq.knobs() : []);
  /** @param {PointerEvent | MouseEvent | WheelEvent} ev */
  const at = (ev) => {
    const r = cv.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  /** What a move means now (a drag of the selected handle), or null. @param {PointerEvent} ev */
  function moveIntent(ev) {
    if (!dragging || !sel) return null;
    const p = at(ev);
    if (sel.kind === 'knob') return { id: 'eq.knob', args: { i: sel.i, gain: ax.yg(p.y) } };
    const b = bands()[sel.i];
    return b ? { id: 'eq.band-set', args: { i: sel.i, patch: dragBand(ax, b, p.x, p.y) } } : null;
  }
  /** @param {WheelEvent} ev */
  function wheelIntent(ev) {
    const p = at(ev);
    const h = hit(hs, p.x, p.y) || sel;
    const b = h?.kind === 'band' ? bands()[h.i] : null;
    if (!h || !b) return null;
    ev.preventDefault();
    sel = h;
    return { id: 'eq.band-set', args: { i: h.i, patch: { q: wheelQ(b.q, ev.deltaY) } } };
  }
  /** @param {MouseEvent} ev */
  function addIntent(ev) {
    const p = at(ev);
    if (hit(hs, p.x, p.y)) return null;
    return { id: 'eq.band-add', args: { type: 'peaking', freq: roundFreq(ax.xf(p.x)), gain: roundGain(ax.yg(p.y)), q: 1 } };
  }
  /** Delete removes the selected band; arrows nudge it (Shift: finer). @param {KeyboardEvent} ev */
  function keyIntent(ev) {
    const b = sel?.kind === 'band' ? bands()[sel.i] : null;
    if (!sel) return null;
    if (b && (ev.key === 'Delete' || ev.key === 'Backspace')) return (ev.preventDefault(), { id: 'eq.band-remove', args: sel.i });
    const step = ev.shiftKey ? 0.1 : 0.5;
    const dg = ev.key === 'ArrowUp' ? step : ev.key === 'ArrowDown' ? -step : 0;
    const df = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (!dg && !df) return null;
    ev.preventDefault();
    if (sel.kind === 'knob') return dg ? { id: 'eq.knob', args: { i: sel.i, gain: (eq.knobs()[sel.i] || 0) + dg } } : null;
    if (!b) return null;
    return { id: 'eq.band-set', args: { i: sel.i, patch: { gain: roundGain(b.gain + dg), freq: roundFreq(b.freq * Math.pow(2, df / (ev.shiftKey ? 24 : 6))) } } };
  }

  // ui-only: picks the handle under the pointer; the moves that follow run commands
  cv.addEventListener('pointerdown', (ev) => {
    const p = at(ev);
    sel = hit(hs, p.x, p.y);
    dragging = !!sel;
    if (sel) cv.setPointerCapture(ev.pointerId);
    draw();
  });
  cv.addEventListener('pointermove', (ev) => {
    const c = moveIntent(ev);
    if (c) commands.run(c.id, c.args);
  });
  // ui-only: the drag ends
  cv.addEventListener('pointerup', () => void (dragging = false));
  cv.addEventListener('wheel', (ev) => {
    const c = wheelIntent(ev);
    if (c) commands.run(c.id, c.args);
  }, { passive: false });
  cv.addEventListener('dblclick', (ev) => {
    const c = addIntent(ev);
    if (c) commands.run(c.id, c.args);
  });
  cv.addEventListener('keydown', (ev) => {
    const c = keyIntent(ev);
    if (c) commands.run(c.id, c.args);
  });

  function draw() {
    const r = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) (cv.width = Math.round(w * dpr)), (cv.height = Math.round(h * dpr));
    const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(cv);
    const col = (/** @type {string} */ v, /** @type {string} */ d) => css.getPropertyValue(v).trim() || d;
    const fg = col('--ovl-fg', '#d8f0c8'), dim = col('--ovl-dim', '#7f9a72'), hi = col('--ovl-hi', '#2c4a22'), warn = col('--ovl-warn', '#f0b040');
    const sr = eq.sampleRate();
    const plan = eq.plan();
    const pb = bands();
    const kb = eq.knobsOn() ? knobBands(eq.knobs()) : [];
    const opts = { points: Math.max(64, Math.min(512, w)), fmin: FMIN, fmax: FMAX };
    const prof = curve(pb, sr, opts);
    const knob = curve(kb, sr, opts);
    const sum = prof.db.map((v, i) => v + knob.db[i] + plan.preampDb);
    ax = axes(w, h, rangeFor(sum));
    hs = handles(ax, pb, knobs());
    g.clearRect(0, 0, w, h);
    g.font = '11px system-ui, sans-serif';
    g.lineWidth = 1;
    g.strokeStyle = hi;
    g.fillStyle = dim;
    for (const f of GRID_F) {
      const x = Math.round(ax.fx(f)) + 0.5;
      g.beginPath(), g.moveTo(x, 0), g.lineTo(x, h), g.stroke();
      const lab = freqLabel(f);
      const lw = g.measureText(lab).width;
      g.fillText(lab, x + 2 + lw > w ? x - lw - 2 : x + 2, h - 3);
    }
    for (let db = -ax.range; db <= ax.range; db += ax.range > 15 ? 6 : 5) {
      const y = Math.round(ax.gy(db)) + 0.5;
      g.beginPath(), g.moveTo(0, y), g.lineTo(w, y), g.stroke();
      const mark = (db > 0 ? '+' : '') + db;
      g.fillText(mark, 2, y - 2);
    }
    /** @param {Float64Array} fs @param {ArrayLike<number>} db @param {string} c @param {number} lw @param {number[]} dash */
    const line = (fs, db, c, lw, dash) => {
      g.strokeStyle = c, g.lineWidth = lw, g.setLineDash(dash);
      g.beginPath();
      for (let i = 0; i < fs.length; i++) (i ? g.lineTo : g.moveTo).call(g, ax.fx(fs[i]), ax.gy(db[i]));
      g.stroke();
      g.setLineDash([]);
    };
    if (pb.length && kb.length) line(prof.freqs, prof.db, dim, 1, []);
    if (kb.length) line(knob.freqs, knob.db, dim, 1, [4, 3]);
    line(prof.freqs, sum, eq.comparing() ? dim : fg, 2, []);
    for (const hd of hs) {
      const on = hd.kind === 'band' ? pb[hd.i].on !== false : true;
      g.fillStyle = sel && sel.kind === hd.kind && sel.i === hd.i ? warn : on ? fg : dim;
      g.beginPath();
      if (hd.kind === 'band') g.arc(hd.x, hd.y, 6, 0, Math.PI * 2);
      else g.rect(hd.x - 4, hd.y - 4, 8, 8);
      g.fill();
      if (hd.kind === 'band') (g.fillStyle = hi), g.fillText(String(hd.i + 1), hd.x - (hd.i > 8 ? 6 : 3), hd.y + 4);
    }
    cv.setAttribute('aria-label', o.t('eq:editor.curve', { bands: pb.length, knobs: kb.length, preamp: plan.preampDb.toFixed(1) }));
  }
  /** Where a handle was drawn, in page coordinates (tests, the a11y mirror). @param {'band' | 'knob'} kind @param {number} i */
  const handleAt = (kind, i) => {
    const h = hs.find((x) => x.kind === kind && x.i === i);
    const r = cv.getBoundingClientRect();
    return h ? { x: r.left + h.x, y: r.top + h.y } : null;
  };
  return { el: cv, draw, selected: () => sel, handleAt };
}
