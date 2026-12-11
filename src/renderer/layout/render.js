/* The layout on screen (B19). Hi-Fi Rack (the rack panel alone) leaves the page as it
   has always been: the tabs, the face, the chin and the library, untouched, so the face is
   pixel for pixel what it was; only its docked toolbars are the layout's. Every other
   layout lays its panels and toolbars out absolutely from place(); the face then draws
   off screen and its parts copy from it, and the library screen moves into its panel. */
import { place } from '../../shared/layout/place.js';
import { treePanels, shownBars } from '../../shared/layout/doc.js';
import { FACE_SLOTS } from '../../shared/layout/slots.js';
import { panelFactory } from './panels.js';

/**
 * @param {{app: HTMLElement, face: any, libRoot: () => HTMLElement | null,
 *   bars: ReturnType<typeof import('./toolbar.js').createToolbars>,
 *   t: (k: string, p?: any) => string, commands: import('../../contracts/commands.js').Commands}} o
 */
export function createRenderer(o) {
  const { app, face } = o;
  const box = document.createElement('div');
  box.className = 'lay';
  /** @type {Map<string, {host: HTMLElement, comp: import('./panels.js').PanelComponent}>} */
  const live = new Map();
  /** @type {import('../../shared/layout/doc.js').LayoutDoc | null} */
  let doc = null;
  let rackMode = true;

  /** @param {import('../../shared/layout/doc.js').LayoutDoc} d */
  function render(d) {
    doc = d;
    const panels = treePanels(d.root);
    const shown = new Set(shownBars(d));
    face.setAway(Object.keys(FACE_SLOTS).filter((s) => !d.bars.face.items.includes(s)));
    const rack = panels.length === 1 && panels[0] === 'rack';
    if (rack) toRack(d);
    else toLayout(d);
    app.dataset.layout = d.id;
    app.dispatchEvent(new CustomEvent('layout:rendered', { detail: { shown: [...shown] } }));
  }

  /** @param {import('../../shared/layout/doc.js').LayoutDoc} d */
  function toRack(d) {
    for (const [id, p] of live) { p.comp.dispose(); p.host.remove(); live.delete(id); }
    box.remove();
    const wasLayout = !rackMode;
    rackMode = true;
    app.classList.remove('lay-on');
    o.bars.render(face.chinDock, 'chin', d, { dir: 'row', chin: true });
    if (wasLayout) void o.commands.run('face.show-player').catch(() => {});
  }

  /** @param {import('../../shared/layout/doc.js').LayoutDoc} d */
  function toLayout(d) {
    if (rackMode) {
      rackMode = false;
      face.show('player');
      app.classList.add('lay-on');
      app.appendChild(box);
    }
    face.chinDock.replaceChildren();
    const r = app.getBoundingClientRect();
    const placed = place(d, { x: 0, y: 0, w: r.width, h: r.height });
    const want = new Set(placed.flatMap((p) => (p.kind === 'panel' ? [p.panel] : [])));
    for (const [id, p] of live) if (!want.has(id)) { p.comp.dispose(); p.host.remove(); live.delete(id); }
    for (const el of [...box.children]) if (!(/** @type {HTMLElement} */ (el).dataset.panel)) el.remove();
    for (const p of placed) {
      if (p.kind === 'panel') {
        let it = live.get(p.panel);
        if (!it) {
          const host = document.createElement('div');
          host.className = 'lay-panel';
          host.dataset.panel = p.panel;
          host.setAttribute('aria-label', o.t(`layout:panel.${p.panel}`));
          host.setAttribute('role', 'region'); /* B22: a landmark a screen reader can jump to */
          box.appendChild(host);
          const make = panelFactory(p.panel);
          it = { host, comp: make ? make() : { mount() {}, resize() {}, dispose() {} } };
          live.set(p.panel, it);
          pos(host, p.rect);
          it.comp.mount(host, p.rect);
        } else {
          pos(it.host, p.rect);
          it.comp.resize(p.rect);
        }
      } else if (p.kind === 'toolbar') {
        const el = document.createElement('div');
        pos(el, p.rect);
        o.bars.render(el, p.bar, d, { dir: p.dir });
        box.appendChild(el);
      } else if (p.kind === 'tabs') {
        const el = document.createElement('div');
        el.className = 'lay-tabs';
        el.setAttribute('role', 'tablist');
        pos(el, p.rect);
        p.tabs.forEach((name, i) => {
          const b = document.createElement('button');
          b.className = 'sttab' + (i === p.active ? ' on' : '');
          b.setAttribute('role', 'tab');
          b.setAttribute('aria-selected', String(i === p.active));
          b.textContent = o.t(`layout:panel.${name}`);
          b.dataset.labelKey = `layout:panel.${name}`;
          b.addEventListener('click', () => void o.commands.run('layout.tab', { path: p.path, i }).catch(() => {}));
          el.appendChild(b);
        });
        box.appendChild(el);
      } else if (p.kind === 'gutter') {
        const el = document.createElement('div');
        el.className = `lay-gutter lay-gutter-${p.dir}`;
        el.dataset.path = JSON.stringify(p.path);
        el.dataset.i = String(p.i);
        el.dataset.span = String(p.span);
        pos(el, p.rect);
        box.appendChild(el);
      }
    }
  }

  const ro = new ResizeObserver(() => { if (doc && !rackMode) toLayout(doc); });
  ro.observe(app);

  return {
    render,
    box,
    rackMode: () => rackMode,
    /** the library screen is wanted back where it lives (its own tab) */
    panels: () => [...live.keys()],
  };
}

/** @param {HTMLElement} el @param {import('../../shared/layout/place.js').Rect} r */
function pos(el, r) {
  el.style.left = `${r.x}px`;
  el.style.top = `${r.y}px`;
  el.style.width = `${r.w}px`;
  el.style.height = `${r.h}px`;
}
