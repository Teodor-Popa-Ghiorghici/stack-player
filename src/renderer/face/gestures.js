/* The mouse and wheel on the face, as commands (B11): each pointer event becomes at most
   one {id, args} for commands.run, or null. Only the gesture's own bookkeeping (which
   knob is held, where a drag started, the hovered row) is kept here; nothing plays,
   turns or switches outside a command. */
import { BUTTONS } from './commands_more.js';

/** @typedef {{id: string, args?: any} | null} Intent */

/** @param {any} X  the face's scope (face/index.js) */
export function createGestures(X) {
  const { S } = X.F;
  const { at, hitAt } = X.press;
  const { KNOBS, spanOf } = X.knobs;
  /** @param {any} h @param {number} x */
  const scrubTo = (h, x) => ((x - h.x - 2) / (h.w - 4)) * S.dur;

  /** The labels menu for the word under the pointer (B14). @param {MouseEvent} ev @returns {Intent} */
  function rename(ev) {
    const h = hitAt(at(ev));
    /* B19: a face button given a right-click command in edit mode runs it */
    const alt = h && h.k === 'btn' ? X.buttonAlt?.(h.id) : null;
    if (alt) return alt;
    const l = X.prims.labelAt(at(ev));
    return l ? { id: 'labels.menu', args: { key: l.key, x: ev.clientX, y: ev.clientY } } : null;
  }
  /** @param {MouseEvent} ev @returns {Intent} */
  function down(ev) {
    /* B09: the face draws only on change; a pending frame is drawn first so the hit areas are current */
    X.flush?.();
    const p = at(ev),
      h = hitAt(p);
    if (!h) return null;
    if (h.k === 'btn') {
      if (h.id === 'ab') return { id: 'face.ab', args: true };
      /* B19: the layout says what a face button does (its command, or a sequence) */
      return X.buttonPress?.(h.id) || (BUTTONS[h.id] ? { id: BUTTONS[h.id] } : null);
    }
    if (h.k === 'dir') return { id: 'face.open-folder', args: h.id };
    if (h.k === 'back') return { id: 'face.open-folder', args: null };
    if (h.k === 'row') {
      S.drag = { k: 'row', from: h.id, moved: false };
      return null;
    }
    if (h.k === 'scrub') {
      S.drag = { k: 'scrub', h };
      return { id: 'player.seek', args: scrubTo(h, p.x) };
    }
    if (h.k === 'knob')
      S.drag = { k: 'knob', id: h.id, y0: p.y, v0: KNOBS[h.id] ? KNOBS[h.id].get() : 0, h };
    return null;
  }

  /** @param {MouseEvent} ev @returns {Intent} */
  function move(ev) {
    if (!S.drag) return null;
    const p = at(ev);
    if (S.drag.k === 'scrub') return { id: 'player.seek', args: scrubTo(S.drag.h, p.x) };
    /* dragging a row into a new order is gone: the order is the library's (B10, B16) */
    if (S.drag.k === 'row') return null;
    const k = KNOBS[S.drag.id];
    if (!k) return null;
    const d = (S.drag.y0 - p.y) / 90,
      sp = spanOf(k); /* drag up to turn up */
    let v = S.drag.v0 + d * (sp[1] - sp[0]);
    v = Math.max(sp[0], Math.min(sp[1], v));
    if (k.detent != null && Math.abs(v - k.detent) < (sp[1] - sp[0]) * 0.03) v = k.detent;
    return { id: 'face.knob', args: { id: S.drag.id, value: Math.round(v / k.step) * k.step } };
  }

  /** @returns {Intent} */
  function up() {
    const d = S.drag;
    S.drag = null;
    if (S.ab) return { id: 'face.ab', args: false };
    if (d && d.k === 'row')
      return { id: 'face.play-disc', args: { i: d.from, order: X.list.view() } };
    return null;
  }

  /** @param {WheelEvent} ev @returns {Intent} */
  function wheel(ev) {
    const p = at(ev),
      h = hitAt(p);
    if (h && h.k === 'knob')
      return { id: 'face.knob', args: { id: h.id, by: ev.deltaY < 0 ? 1 : -1 } };
    if (p.x > 336 && p.x < 472 && p.y > 16 && p.y < 140)
      return { id: 'face.scroll', args: ev.deltaY > 0 ? 2 : -2 };
    return null;
  }

  /** The hovered row, for drawing only. @param {MouseEvent} ev */
  function hover(ev) {
    const h = hitAt(at(ev));
    S.hover = h && h.k === 'row' ? h.id : -1;
  }

  /** The search slot's keys: Escape and Enter are commands, the rest is typing. @param {KeyboardEvent} ev @returns {Intent} */
  function searchKey(ev) {
    if (ev.isComposing || ev.keyCode === 229) return null;
    if (ev.key !== 'Escape' && ev.key !== 'Enter') return null;
    ev.preventDefault();
    return { id: ev.key === 'Escape' ? 'face.search-escape' : 'face.search-play' };
  }

  return { down, move, up, wheel, hover, searchKey, rename };
}
