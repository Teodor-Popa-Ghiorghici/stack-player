/* The polite voice (B22): one live region that a screen reader reads when it has a moment.
   It speaks on a track change and when the UI scale changes; never per lyric line, never
   per second of the clock (src/shared/a11y/announce.js). */
import { trackLine, createGate } from '../../shared/a11y/announce.js';

/** @param {{t: (k: string, p?: any) => string, names: ReturnType<typeof import('./labels.js').createNames>}} o */
export function createLive(o) {
  const el = document.createElement('div');
  el.className = 'sr-only a11y-live';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'true');
  o.names.label(el, 'a11y:region.live');
  document.body.appendChild(el);
  let timer = 0;
  /** @param {string} key @param {Record<string, any>} [p] */
  function speak(key, p) {
    /* emptied first, so the same words twice are still read twice */
    el.textContent = '';
    clearTimeout(timer);
    timer = window.setTimeout(() => (el.textContent = o.t(key, p)), 60);
  }
  const gate = createGate();
  /** @param {any} engine @param {() => boolean} on */
  function follow(engine, on) {
    return engine.events.on('track', (/** @type {any} */ e) => {
      const line = trackLine(e.track);
      if (line && on() && gate(String(e.track.id), performance.now())) speak(line.key, line.p);
    });
  }
  return { el, speak, follow, text: () => el.textContent || '' };
}
