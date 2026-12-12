/* Panels (B19): what a layout's leaves show. Every panel is a component with one shape,
   which B21 (now playing, visuals) also uses:
     mount(host, rect)  draw into an absolutely placed element of the given size
     resize(rect)       the element moved or changed size
     dispose()          give back whatever was taken (listeners, elements, canvases)
   The face's parts copy a piece of the rack (face/views.js); the library is the library
   screen itself, moved into the panel; the queue lists the engine's queue; lyrics wait
   for B13 and say so. */

/**
 * @typedef {{x: number, y: number, w: number, h: number}} Rect
 * @typedef {{mount: (host: HTMLElement, rect: Rect) => void, resize: (rect: Rect) => void, dispose: () => void}} PanelComponent
 * @typedef {() => PanelComponent} PanelFactory
 */

/** @type {Map<string, PanelFactory>} */
const REGISTRY = new Map();

/** Add a panel kind (B21 and later areas). @param {string} id @param {PanelFactory} make */
export function registerPanel(id, make) {
  REGISTRY.set(id, make);
  return () => REGISTRY.delete(id);
}
/** @param {string} id */
export const panelFactory = (id) => REGISTRY.get(id);

/**
 * The panels this app has today.
 * @param {{face: any, libRoot: () => HTMLElement | null, home: HTMLElement, engine: any,
 *   t: (k: string, p?: any) => string, commands: import('../../contracts/commands.js').Commands}} o
 */
export function registerBuiltInPanels(o) {
  for (const part of ['transport', 'art', 'nowplaying', 'eq', 'meters', 'spectrum', 'waveform'])
    registerPanel(part, () => {
      /** @type {any} */
      let v = null;
      return {
        mount: (host) => (v = o.face.part(part, host)),
        resize: () => v?.resize(),
        dispose: () => v?.dispose(),
      };
    });
  registerPanel('library', () => {
    /** @type {HTMLElement | null} */
    let el = null;
    return {
      mount(host) {
        el = o.libRoot();
        if (!el) return;
        host.appendChild(el);
        el.style.display = '';
      },
      resize() {},
      dispose() {
        if (el && el.parentElement !== o.home) o.home.appendChild(el);
        if (el) el.style.display = 'none';
      },
    };
  });
  registerPanel('queue', () => queuePanel(o));
  /* B13 registers the real lyrics panel first; this note stays for a build without it */
  if (!REGISTRY.has('lyrics')) registerPanel('lyrics', () => notePanel(o.t('layout:lyrics.none')));
}

/** A panel that only says something. @param {string} words @returns {PanelComponent} */
function notePanel(words) {
  const p = document.createElement('p');
  p.className = 'lay-note';
  p.dataset.labelKey = 'layout:lyrics.none';
  p.textContent = words;
  return { mount: (host) => void host.appendChild(p), resize() {}, dispose: () => p.remove() };
}

/** The engine's queue; the playing track is marked; a click plays that track. @param {any} o @returns {PanelComponent} */
function queuePanel(o) {
  const ol = document.createElement('ol');
  ol.className = 'lay-queue';
  const draw = () => {
    const list = o.engine.queue.list(), at = o.engine.queue.index();
    ol.replaceChildren();
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'lay-note';
      li.textContent = o.t('layout:queue.empty');
      ol.appendChild(li);
      return;
    }
    list.slice(0, 500).forEach((/** @type {any} */ tr, /** @type {number} */ i) => {
      const li = document.createElement('li');
      li.dataset.i = String(i);
      li.className = i === at ? 'on' : '';
      li.textContent = o.t('layout:queue.row', { title: tr.title || tr.name || '', artist: tr.artist || '' });
      ol.appendChild(li);
    });
  };
  const offs = [o.engine.events.on('queue', draw), o.engine.events.on('track', draw)];
  ol.addEventListener('dblclick', (ev) => {
    const li = /** @type {HTMLElement} */ (ev.target).closest('li[data-i]');
    if (li) void o.commands.run('layout.queue-play', Number(/** @type {HTMLElement} */ (li).dataset.i)).catch(() => {});
  });
  return {
    mount(host) { host.appendChild(ol); draw(); },
    resize() {},
    dispose() { offs.forEach((f) => f()); ol.remove(); },
  };
}
