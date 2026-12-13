/* The About page (B24): version, what runs it, the licences of everything bundled, and the
   FFmpeg notice with its source offer. Offline: nothing here is fetched, the licence texts
   are read from files beside the app (electron/ipc/about.js) or from the tree. */
import { componentRows, parseUserAgent, FFMPEG } from '../../shared/about/components.js';
import { createPage } from './overlay.js';

/** @param {string} tag @param {string} [text] @param {string} [cls] */
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

/** @param {{commands: any, i18n: any, bridge: any}} o */
export function mountAbout(o) {
  const { i18n, bridge } = o;
  /** @param {string} k @param {Record<string, string | number>} [p] */
  const t = (k, p) => i18n.t(`about:${k}`, p);
  /** @type {Map<string, () => Promise<void>>} the show / hide of each licence text, by component id */
  const toggles = new Map();

  /** the licence text beside a row: read on demand, shown in place */
  async function textFor(/** @type {string} */ id, /** @type {string} */ where) {
    if (id === 'vt323') {
      // the font's licence is a plain file in the app's own tree, served like any module
      const r = await fetch(new URL('../face/fonts/OFL.txt', import.meta.url)).catch(() => null);
      return r?.ok ? await r.text() : null;
    }
    const got = await bridge.about?.licence(id).catch(() => null);
    return got ? got.text : (void where, null);
  }

  const page = createPage({
    cls: 'about-page',
    title: () => t('title'),
    closeLabel: () => t('cmd.close'),
    closeCommand: 'about.close',
    commands: o.commands,
    prepare: () => i18n.load(['about']),
    async fill(body) {
      const ua = parseUserAgent(navigator.userAgent);
      const folder = await bridge.about?.folder().catch(() => '');
      toggles.clear();
      body.append(
        el('p', 'The Stack', 'big'),
        el('p', t('tagline')),
        el('p', t('version', { version: bridge.version }), 'dim'),
        el('p', t('system', { platform: bridge.platform, electron: ua.electron || '?', chromium: ua.chromium || '?' }), 'dim'),
        el('p', t('maker')),
        el('p', t('offline')),
      );
      body.append(el('h3', t('libs.title')));
      if (folder) body.append(el('p', t('libs.folder', { folder }), 'dim'));
      const table = /** @type {HTMLTableElement} */ (el('table'));
      const head = el('tr');
      for (const k of ['name', 'version', 'licence', 'where']) head.append(Object.assign(el('th', t(`libs.${k}`)), { scope: 'col' }));
      table.append(Object.assign(el('thead'), {}), el('tbody'));
      table.tHead?.append(head);
      for (const c of componentRows({ userAgent: navigator.userAgent })) {
        const tr = el('tr');
        const name = el('td');
        name.append(el('div', c.name), el('div', t(`component.${c.id}`), 'dim'));
        const where = el('td');
        where.append(el('code', c.where));
        tr.append(name, el('td', c.shown), el('td', c.licence), where);
        table.tBodies[0].append(tr);
        if (c.text) {
          const row = el('tr');
          const cell = /** @type {HTMLTableCellElement} */ (el('td'));
          cell.colSpan = 4;
          const btn = /** @type {HTMLButtonElement} */ (el('button', t('libs.show', { name: c.name }), 'ovl-btn'));
          btn.type = 'button';
          btn.setAttribute('aria-expanded', 'false');
          const pre = el('pre');
          pre.hidden = true;
          pre.tabIndex = 0;
          btn.addEventListener('click', () => void o.commands.run('about.licence', c.id));
          toggles.set(c.id, async () => {
            const open = pre.hidden;
            if (open && !pre.textContent) pre.textContent = (await textFor(c.text || '', c.where)) ?? t('libs.missing', { where: c.where });
            pre.hidden = !open;
            btn.setAttribute('aria-expanded', String(open));
            btn.textContent = t(open ? 'libs.hide' : 'libs.show', { name: c.name });
          });
          cell.append(btn, pre);
          row.append(cell);
          table.tBodies[0].append(row);
        }
      }
      body.append(table);
      body.append(
        el('h3', t('ffmpeg.title')),
        el('p', t('ffmpeg.notice', { version: FFMPEG.version })),
        el('p', t('ffmpeg.source', { source: FFMPEG.source, recipe: FFMPEG.recipe, repo: FFMPEG.repo })),
        el('p', t('ffmpeg.replace')),
      );
    },
  });
  return { open: () => page.open(), close: () => page.close(), isOpen: () => page.isOpen(), el: page.el, toggle: (/** @type {string} */ id) => toggles.get(id)?.() };
}
