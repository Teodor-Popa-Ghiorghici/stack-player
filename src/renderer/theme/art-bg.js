/* "Blurred art background": the cover of the disc in the tray, blurred behind the whole
   window (theme.css draws it). Follows track changes; costs nothing while off. */
import { thumbUrl } from '../face/art.js';

/** @param {{face: () => any, engine: any}} o */
export function createArtBackground(o) {
  const html = document.documentElement;
  let on = false;
  /** @type {(() => void) | null} */
  let off = null;
  /** @param {string} url */
  const set = (url) => (url ? html.style.setProperty('--art-bg', `url("${url}")`) : html.style.removeProperty('--art-bg'));
  function update() {
    const S = o.face()?.S;
    const t = S && S.list[S.ix];
    if (!on || !t) return set('');
    set(thumbUrl(t, (/** @type {string} */ url) => on && set(url)));
  }
  return {
    /** @param {boolean} v */
    enable(v) {
      on = v;
      if (v && !off) off = o.engine.events.on('track', () => setTimeout(update, 60));
      if (!v && off) { off(); off = null; }
      update();
    },
  };
}
