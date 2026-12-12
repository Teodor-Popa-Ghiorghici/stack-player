/* The face's controls as real elements (B22): a transparent layer over a face canvas (the
   whole rack, or one part of it in a layout panel) holding one button or slider per control
   the face drew, in the rack's reading order, each placed exactly over its control. The
   pointer passes through to the canvas; the keyboard and screen readers use the layer, and
   the focus ring is drawn where the control is. Built from the face's hit list, so a button
   moved off the face, a new row on the shelf or a different preset follows by itself. */
import { controlsOf, signature } from '../../shared/a11y/controls.js';

/**
 * @param {{X: any, canvas: HTMLCanvasElement, room: {x: number, y: number, w: number, h: number},
 *   names: ReturnType<typeof import('./labels.js').createNames>, describer: ReturnType<typeof import('./describe.js').createDescriber>,
 *   run: (id: string, args?: any) => void}} o
 */
export function createMirror(o) {
  const { X, canvas, room, describer } = o;
  const layer = document.createElement('div');
  layer.className = 'a11y-mirror';
  layer.setAttribute('role', 'group');
  o.names.label(layer, 'a11y:region.face');
  canvas.insertAdjacentElement('afterend', layer);
  /** @type {Map<string, HTMLElement>} */
  const els = new Map();
  /** @type {Map<HTMLElement, any>} */
  const ctl = new Map();
  let sig = '', box = '';

  const commands = { run: o.run };
  /**
   * A key on a mirrored control: A/B is held (down bypasses, up returns), a slider turns.
   * @param {KeyboardEvent} ev @param {any} c @param {boolean} down @returns {{id: string, args?: any} | null}
   */
  function keyIntent(ev, c, down) {
    if (c.k === 'btn' && c.id === 'ab' && (ev.key === ' ' || ev.key === 'Enter')) {
      ev.preventDefault();
      return ev.repeat ? null : { id: 'face.ab', args: down };
    }
    const s = down ? describer.slide(c, ev.key) : null;
    if (s) ev.preventDefault();
    return s;
  }

  /** @param {any} c */
  function make(c) {
    const d = describer.describe(c);
    if (!d) return null;
    const el = document.createElement(d.role === 'button' ? 'button' : 'div');
    el.className = 'a11y-c';
    if (d.role === 'button') /** @type {HTMLButtonElement} */ (el).type = 'button';
    else {
      el.setAttribute('role', 'slider');
      el.setAttribute('aria-orientation', c.k === 'scrub' ? 'horizontal' : 'vertical');
      el.tabIndex = 0;
    }
    el.dataset.ctl = c.key;
    el.addEventListener('click', () => {
      const p = describer.press(ctl.get(el));
      if (p) commands.run(p.id, p.args);
    });
    el.addEventListener('keydown', (/** @type {any} */ ev) => {
      const i = keyIntent(/** @type {KeyboardEvent} */ (ev), ctl.get(el), true);
      if (i) commands.run(i.id, i.args);
    });
    el.addEventListener('keyup', (/** @type {any} */ ev) => {
      const i = keyIntent(/** @type {KeyboardEvent} */ (ev), ctl.get(el), false);
      if (i) commands.run(i.id, i.args);
    });
    return el;
  }

  /** @param {HTMLElement} el @param {string} k @param {string | null} v */
  const attr = (el, k, v) => {
    if (v == null) { if (el.hasAttribute(k)) el.removeAttribute(k); }
    else if (el.getAttribute(k) !== v) el.setAttribute(k, v);
  };

  /** Brings the layer in line with what the face drew last frame. */
  function sync() {
    if (!canvas.isConnected) return;
    const inRoom = X.F.hits.filter((/** @type {any} */ h) => h.x >= room.x - 1 && h.y >= room.y - 1 && h.x + h.w <= room.x + room.w + 1 && h.y + h.h <= room.y + room.h + 1);
    const cs = controlsOf(inRoom);
    const cw = canvas.offsetWidth, ch = canvas.offsetHeight;
    const b = `${canvas.offsetLeft},${canvas.offsetTop},${cw},${ch}`;
    const s = signature(cs);
    if (s !== sig || b !== box) {
      sig = s; box = b;
      Object.assign(layer.style, { left: canvas.offsetLeft + 'px', top: canvas.offsetTop + 'px', width: cw + 'px', height: ch + 'px' });
      const k = Math.min(cw / room.w, ch / room.h), ox = (cw - room.w * k) / 2, oy = (ch - room.h * k) / 2;
      const keep = new Set(cs.map((c) => c.key));
      for (const [key, el] of els) if (!keep.has(key)) { els.delete(key); ctl.delete(el); el.remove(); }
      /** @type {HTMLElement | null} */
      let prev = null;
      for (const c of cs) {
        let el = els.get(c.key) || null;
        if (!el) {
          el = make(c);
          if (!el) continue;
          els.set(c.key, el);
        }
        ctl.set(el, c);
        Object.assign(el.style, { left: ox + (c.x - room.x) * k + 'px', top: oy + (c.y - room.y) * k + 'px', width: c.w * k + 'px', height: c.h * k + 'px' });
        /* the Tab order is the DOM order: put each where the rack's reading order says */
        const want = prev ? prev.nextElementSibling : layer.firstElementChild;
        if (want !== el) layer.insertBefore(el, want);
        prev = el;
      }
    }
    for (const [el, c] of ctl) {
      const d = describer.describe(c);
      if (!d) continue;
      attr(el, 'aria-label', d.name);
      attr(el, 'aria-pressed', d.pressed === undefined ? null : String(d.pressed));
      attr(el, 'aria-current', d.current ? 'true' : null);
      if (d.role === 'slider') {
        attr(el, 'aria-valuemin', String(d.min));
        attr(el, 'aria-valuemax', String(d.max));
        attr(el, 'aria-valuenow', String(d.now));
        attr(el, 'aria-valuetext', d.text || null);
      }
    }
  }

  return {
    sync,
    layer,
    /** @param {string} key */
    element: (key) => els.get(key) || null,
    dispose() { layer.remove(); els.clear(); ctl.clear(); },
  };
}
