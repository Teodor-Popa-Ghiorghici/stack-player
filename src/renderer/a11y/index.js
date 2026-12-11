/* Accessibility (B22): the face's canvas controls mirrored as real elements, the keys a
   focused control needs kept from the keymap, a visible focus ring, the UI scale, reduced
   motion and a polite "now playing". See README.md. */
import { ownsKey } from '../../shared/a11y/keys.js';
import { stepScale, clampScale } from '../../shared/a11y/scale.js';
import { PARTS } from '../face/views.js';
import { createDescriber } from './describe.js';
import { createMirror } from './mirror.js';
import { createLive } from './live.js';
import { registerA11yCommands } from './commands.js';
import { followLibrary } from './library.js';
import { nameFields } from './fields.js';
import { createNames } from './labels.js';

/* the layer is brought in line every few frames (and at once after a key): cheap enough
   for the idle budget, quick enough that a turned knob reads its new value */
const EVERY = 6;

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n, bridge: import('../bridge.js').Bridge,
 *   engine: any, face: any, guards: Array<(ev: KeyboardEvent, chord: string) => boolean>}} o
 */
export function mountA11y(o) {
  const { commands, settings, i18n, face } = o;
  const t = i18n.t;
  const X = face.scope;
  const S = face.S;
  const run = (/** @type {string} */ id, /** @type {any} */ args) => {
    commands.run(id, args).then(() => (X.kick?.(), mirrors.forEach((m) => m.sync())), (e) => console.error(`command ${id} failed: ${e?.message || e}`));
  };
  const describer = createDescriber({ X, commands, t });
  const names = createNames({ t });

  /* ---- the mirrors: the whole rack, and each part of it a layout shows ---- */
  /** @type {Set<ReturnType<typeof createMirror>>} */
  const mirrors = new Set();
  /** @param {HTMLCanvasElement} cv */
  const quiet = (cv) => {
    /* the canvas is a picture of the controls; the mirror is what Tab and a screen reader reach */
    cv.tabIndex = -1;
    cv.setAttribute('role', 'img');
    names.label(cv, 'a11y:region.face');
  };
  quiet(X.cv);
  mirrors.add(createMirror({ X, canvas: X.cv, room: PARTS.rack, names, describer, run }));
  /* a layout panel showing a part of the face (face/views.js) gets a mirror of that part;
     found in the page rather than by wrapping face.part, so the order things mount in does not matter */
  /** @type {Map<HTMLCanvasElement, ReturnType<typeof createMirror>>} */
  const parts = new Map();
  const findParts = () => {
    for (const [cv, m] of parts) if (!cv.isConnected) { parts.delete(cv); mirrors.delete(m); m.dispose(); }
    for (const cv of /** @type {HTMLCanvasElement[]} */ ([...partCanvases])) {
      if (parts.has(cv)) continue;
      quiet(cv);
      const m = createMirror({ X, canvas: cv, room: PARTS[cv.dataset.part || ''] || PARTS.rack, names, describer, run });
      parts.set(cv, m);
      mirrors.add(m);
    }
  };
  const partCanvases = document.getElementsByClassName('facepart');
  /* outside the Hi-Fi Rack the whole face is drawn off screen for the parts to copy: keep
     its controls out of the Tab order and the screen reader's reading */
  const app = /** @type {HTMLElement} */ (document.getElementById('app'));
  const offscreen = () => (X.wrap.inert = app.classList.contains('lay-on'));
  new MutationObserver(offscreen).observe(app, { attributes: true, attributeFilter: ['class'] });
  offscreen();
  /* the search slot's real field has no visible label of its own */
  names.label(X.search, 'a11y:search');

  /* ---- the library list, and fields labelled only by the word beside them ---- */
  const library = followLibrary({ names });
  let libOn = library.attach();
  nameFields();
  i18n.events.on('changed', () => (names.relabel(), X.kick?.()));

  /* ---- reduced motion: the disc and the LCD's marquee hold still ---- */
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const reduce = () => {
    const m = settings.get('a11y.motion');
    return m === 'reduce' || (m === 'system' && media.matches);
  };
  const wearMotion = () => document.documentElement.classList.toggle('a11y-reduce', reduce());
  media.addEventListener('change', wearMotion);
  wearMotion();

  const tick = () => {
    if (!libOn) libOn = library.attach();
    if (partCanvases.length || parts.size) findParts();
    for (const m of mirrors) m.sync();
  };
  /* the face draws only while something moves (B09): sync every few frames, and once more
     after the last frame of a burst, so the layer ends where the face came to rest */
  let n = 0, trail = 0;
  X.views.add({
    blit() {
      if (document.documentElement.classList.contains('a11y-reduce')) S.marquee = 0;
      clearTimeout(trail);
      trail = window.setTimeout(tick, 120);
      if (++n % EVERY === 0) tick();
    },
  });
  /* the spin is the face's to advance; reduced motion keeps handing it back where it was */
  let held = S.spin;
  X.views.add({ blit() { if (document.documentElement.classList.contains('a11y-reduce')) S.spin = held; else held = S.spin; } });

  /* ---- keys: Tab moves focus, a focused control keeps its own keys ---- */
  o.guards.push((ev, chord) => {
    const el = /** @type {HTMLElement | null} */ (ev.target instanceof HTMLElement ? ev.target : null);
    const f = el && el !== document.body ? { tag: el.tagName, role: el.getAttribute('role') } : null;
    return ownsKey(chord, f, /** @type {any} */ (settings.get('a11y.tabKey')));
  });
  /* the ring shows for keyboard use only, so a click never leaves a yellow frame behind */
  const root = document.documentElement;
  /* ui-only: the ring is for keyboard use */
  addEventListener('keydown', (ev) => { if (ev.key === 'Tab' || ev.key.startsWith('Arrow')) root.classList.add('a11y-kbd'); }, true);
  /* ui-only: a click hides it again */
  addEventListener('mousedown', () => root.classList.remove('a11y-kbd'), true);

  /* ---- scale and the polite voice ---- */
  const live = createLive({ t, names });
  const zoom = () => o.bridge.a11y?.zoom(clampScale(Number(settings.get('a11y.scale'))) / 100);
  zoom();
  /** @param {number} v */
  const setScale = (v) => {
    settings.set('a11y.scale', clampScale(v));
    zoom();
    live.speak('a11y:announce.scale', { v: clampScale(v) });
  };
  registerA11yCommands({
    commands, settings,
    scale: { up: () => setScale(stepScale(Number(settings.get('a11y.scale')), 1)), down: () => setScale(stepScale(Number(settings.get('a11y.scale')), -1)), reset: () => setScale(100) },
    motion: wearMotion,
  });
  live.follow(o.engine, () => !!settings.get('a11y.announce'));

  /* the face may be at rest already: build the layers now, and draw once so they are current */
  tick();
  X.kick?.();
  commands.events.on('ran', () => X.kick?.());

  return {
    mirrors,
    live,
    /** every mirrored control now, for the tests: key, role, name, value text, pressed */
    controls: () => [...mirrors].flatMap((m) => [...m.layer.children].map((e) => ({
      key: /** @type {HTMLElement} */ (e).dataset.ctl, role: e.getAttribute('role') || e.tagName.toLowerCase(),
      name: e.getAttribute('aria-label'), text: e.getAttribute('aria-valuetext'), pressed: e.getAttribute('aria-pressed'),
    }))),
  };
}
