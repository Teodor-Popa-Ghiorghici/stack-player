/* Test-only: is every word on screen whole and translated? Run in a pseudo-locale by the
   observe scenario `labels` (tools/observe/scenarios/labels.mjs) and the e2e spec. For
   every visible text node outside the user's data it checks that no ancestor that clips
   (overflow hidden/clip) cuts it sideways, and in en-XA that it holds no plain ASCII word
   (English that never went through t()). The face's canvas words report how far they
   had to be condensed to fit their place. */

/* the user's data (rows, tiles, folder and label names, the playing title), names of
   languages written in themselves, and text kept for screen readers only */
const DATA = '[data-i], input, textarea, select, script, style, [contenteditable="true"], .lb-now, [data-place^="folder:"], [data-place^="label:"], body [lang], .sr-only';
const CLIPS = new Set(['hidden', 'clip']);

/**
 * @param {{lang: string, faceLabels: () => {key: string, text: string, squeeze: number}[],
 *   minSqueeze?: number}} o
 * @returns {{clipped: string[], untranslated: string[], squeezed: string[], measured: number}}
 */
export function checkWords(o) {
  const min = o.minSqueeze ?? 0.4;
  /** @type {string[]} */ const clipped = [];
  /** @type {string[]} */ const untranslated = [];
  let measured = 0;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = (n.nodeValue || '').trim();
    const el = n.parentElement;
    if (!text || !el || el.closest(DATA)) continue;
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || !el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    measured++;
    for (let a = /** @type {HTMLElement | null} */ (el); a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (!CLIPS.has(cs.overflowX) && !CLIPS.has(cs.overflow)) continue;
      const b = a.getBoundingClientRect();
      const inView = r.bottom > b.top && r.top < b.bottom;
      if (inView && (r.right > b.right + 1 || r.left < b.left - 1)) {
        clipped.push(`${text} (${a.className || a.tagName})`);
        break;
      }
    }
    if (o.lang === 'en-XA' && /[A-Za-z]{3,}/.test(text.replace(/\bVT323\b|kHz|dB/g, '')))
      untranslated.push(text);
  }
  const squeezed = o
    .faceLabels()
    .filter((l) => l.squeeze < min)
    .map((l) => `${l.key} "${l.text}" ${l.squeeze.toFixed(2)}`);
  measured += o.faceLabels().length;
  return { clipped, untranslated, squeezed, measured };
}
