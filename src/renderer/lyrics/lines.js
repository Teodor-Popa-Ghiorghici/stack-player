/* The lyric lines on screen: only the window around the anchor exists (model.lineWindow),
   each a button (click or Enter seeks), words as spans the fill sweeps over. The strip
   glides so the anchor line sits one third down; CSS turns the glide off for reduced motion. */
import { lineWindow } from './model.js';

/** @typedef {import('../../contracts/lyrics.js').LyricLine} LyricLine */

/**
 * @param {HTMLElement} strip  absolutely placed in the view; its children are the lines
 */
export function createLines(strip) {
  /** @type {Map<number, HTMLElement>} */
  const els = new Map();
  /** @type {LyricLine[]} */
  let lines = [];
  let y = 0;
  let duet = false;
  let showTr = true;
  /* what the last place() and mark() did: most frames change neither, and reading
     offsetTop after the word fill wrote styles would force a layout every frame */
  let placed = '';
  let marked = '';

  /** @param {LyricLine} l @param {number} i */
  function make(l, i) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lyr-line';
    b.dataset.i = String(i);
    b.tabIndex = -1;
    /* a right-to-left line starts on the right */
    b.dir = 'auto';
    if (!l.text) b.classList.add('lyr-break');
    if (duet && l.voice) b.dataset.voice = l.voice;
    const text = document.createElement('span');
    text.className = 'lyr-text';
    text.dir = 'auto';
    if (l.words?.length)
      for (const w of l.words) {
        const s = document.createElement('span');
        s.className = 'w';
        s.textContent = w.text;
        text.append(s);
      }
    else text.textContent = l.text;
    b.append(text);
    if (l.tr && showTr) {
      const tr = document.createElement('span');
      tr.className = 'lyr-tr';
      tr.dir = 'auto';
      tr.textContent = l.tr;
      b.append(tr);
    }
    return b;
  }

  /** px from the strip's top to a fractional line index's middle @param {number} at */
  function middle(at) {
    const i = Math.max(0, Math.floor(at));
    const el = els.get(i);
    if (!el) return null;
    const m = el.offsetTop + el.offsetHeight / 2;
    const nx = els.get(i + 1);
    const f = at - i;
    return nx && f > 0 ? m + f * (nx.offsetTop + nx.offsetHeight / 2 - m) : m;
  }

  return {
    els,
    /** @param {LyricLine[]} next @param {{duet: boolean, translation: boolean}} opt */
    reset(next, opt) {
      lines = next;
      duet = opt.duet;
      showTr = opt.translation;
      els.clear();
      strip.replaceChildren();
      strip.style.transition = 'none';
      y = 0;
      placed = marked = '';
      strip.style.transform = '';
    },
    /**
     * Makes the window's lines exist and moves the strip so `at` sits at one third.
     * @param {number} at fractional line index  @param {number} height view height px
     */
    place(at, height) {
      const { from, to } = lineWindow(lines.length, at, height);
      const memo = `${at}|${height}|${from}|${to}`;
      if (memo === placed) return;
      placed = memo;
      marked = '';
      /* a line that stays keeps its place on screen while lines come and go above it */
      const keep = [...els.keys()].find((k) => k >= from && k < to);
      const before = keep === undefined ? null : /** @type {HTMLElement} */ (els.get(keep)).offsetTop;
      for (const [k, el] of els) if (k < from || k >= to) (el.remove(), els.delete(k));
      let prev = /** @type {HTMLElement | null} */ (null);
      for (let k = from; k < to; k++) {
        let el = els.get(k);
        if (!el) {
          el = make(lines[k], k);
          els.set(k, el);
          if (prev) prev.after(el);
          else strip.prepend(el);
        }
        prev = el;
      }
      if (keep !== undefined && before !== null) {
        const d = /** @type {HTMLElement} */ (els.get(keep)).offsetTop - before;
        if (d) {
          strip.style.transition = 'none';
          y -= d;
          strip.style.transform = `translateY(${y}px)`;
          void strip.offsetHeight;
        }
      }
      strip.style.transition = '';
      const m = middle(at);
      if (m === null) return;
      const want = Math.round(height / 3 - m);
      if (Math.abs(want - y) >= 1) {
        y = want;
        strip.style.transform = `translateY(${y}px)`;
      }
    },
    /** Classes for the lit line, the lines already sung and the next ones. @param {number} index @param {boolean} active @param {number} nextCount */
    mark(index, active, nextCount = 2) {
      const memo = `${index}|${active}`;
      if (memo === marked) return;
      marked = memo;
      for (const [k, el] of els) {
        el.classList.toggle('on', active && k === index);
        el.classList.toggle('past', k < index || (!active && k === index));
        el.classList.toggle('next', k > index && k <= index + nextCount);
      }
    },
    /** Word fill of the lit line. @param {number} index @param {number[]} words */
    fill(index, words) {
      const el = els.get(index);
      if (!el || !words.length) return;
      const spans = el.querySelectorAll('.w');
      words.forEach((f, k) => {
        const s = /** @type {HTMLElement | undefined} */ (spans[k]);
        const v = (Math.round(f * 100) / 100).toString();
        if (s && s.style.getPropertyValue('--f') !== v) s.style.setProperty('--f', v);
      });
    },
    /** The line Enter would play, shown while the listener scrolls. @param {number} i */
    cue(i) {
      for (const [k, el] of els) el.classList.toggle('cue', k === i);
    },
    /** The lit line's element, for the test hook. */
    lit: () => [...els.entries()].find(([, el]) => el.classList.contains('on'))?.[0] ?? -1,
  };
}
