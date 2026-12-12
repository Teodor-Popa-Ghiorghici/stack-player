/* A small lyrics strip that follows the audio clock while a song previews in the review or
   the tap editor: the line before, the lit line, the next one. Frames run only while it is
   on and the audio plays. */
import { pickLine } from '../../shared/lyrics/picker.js';

/** @typedef {import('../../contracts/lyrics.js').LyricDoc} LyricDoc */

/**
 * @param {{engine: any}} o
 */
export function createPreview(o) {
  /** @type {{doc: () => LyricDoc | null, offset: () => number, host: () => HTMLElement | null, length: number, onLine?: (i: number) => void} | null} */
  let cur = null;
  let raf = 0;
  let shown = -2;

  function frame() {
    raf = 0;
    if (!cur) return;
    const doc = cur.doc();
    const host = cur.host();
    if (doc && host) {
      const p = doc.kind === 'synced' ? pickLine(doc, o.engine.clock(), cur.offset(), { length: cur.length }) : null;
      const i = p ? (p.active ? p.index : -1) : 0;
      if (i !== shown || !host.firstElementChild?.classList.contains('lt-pv')) {
        shown = i;
        draw(host, doc, i, p ? p.index : 0);
        cur.onLine?.(i);
      }
    }
    if (o.engine.state() === 'playing' || o.engine.state() === 'loading') raf = requestAnimationFrame(frame);
  }

  return {
    /** @param {NonNullable<typeof cur>} c */
    start(c) {
      cur = c;
      shown = -2;
      if (!raf) raf = requestAnimationFrame(frame);
    },
    /** Ask for one frame (after a seek or an offset change while paused). */
    kick() {
      shown = -2;
      if (cur && !raf) raf = requestAnimationFrame(frame);
    },
    stop() {
      cur = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    on: () => !!cur,
    lit: () => shown,
  };
}

/** @param {HTMLElement} host @param {LyricDoc} doc @param {number} lit @param {number} at */
function draw(host, doc, lit, at) {
  const box = document.createElement('div');
  box.className = 'lt-pv';
  const from = Math.max(0, at - 1);
  for (let k = from; k < Math.min(doc.lines.length, from + 3); k++) {
    const p = document.createElement('p');
    p.className = k === lit ? 'lit' : '';
    p.dir = 'auto';
    p.textContent = doc.lines[k].text;
    box.appendChild(p);
  }
  host.replaceChildren(box);
}
