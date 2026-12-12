/* Is the window on screen? The main window keeps playing when hidden (backgroundThrottling
   is off), so Chromium keeps saying "visible" there: main tells us about hide, minimize,
   show and restore instead (electron/mini.js). Visuals and the disc stop while it is not. */

let shown = true;
/** @type {Set<() => void>} */
const subs = new Set();
/** @type {any} */ (globalThis).stack?.mini?.onShown?.((/** @type {boolean} */ v) => {
  shown = !!v;
  subs.forEach((f) => f());
});

export const isShown = () => shown && document.visibilityState === 'visible';
/** @param {() => void} f */
export function onShown(f) {
  subs.add(f);
  return () => void subs.delete(f);
}
