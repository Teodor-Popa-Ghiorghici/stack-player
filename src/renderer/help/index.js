/* The offline help page (B24): topics from locales/<lang>/help.json, then every shortcut,
   read from the live command registry so a user's own bindings show. No network. */
import { TOPICS, shortcutGroups } from '../../shared/help/topics.js';
import { createPage } from '../about/overlay.js';

/** @param {string} tag @param {string} [text] @param {string} [cls] */
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

/** @param {{commands: any, i18n: any}} o */
export function mountHelp(o) {
  const { i18n, commands } = o;
  /** @param {string} k @param {Record<string, string | number>} [p] */
  const t = (k, p) => i18n.t(`help:${k}`, p);

  const page = createPage({
    cls: 'help-page',
    title: () => t('title'),
    closeLabel: () => t('cmd.close'),
    closeCommand: 'help.close',
    commands,
    // every command's words live in its own area file; load what the list names
    prepare: () => i18n.load(['help', ...new Set(commands.list().map((/** @type {{labelKey: string}} */ c) => c.labelKey.split(':')[0]))]),
    async fill(body) {
      const list = commands.list();
      body.append(el('p', t('intro'), 'dim'));
      const nav = el('nav');
      nav.setAttribute('aria-label', t('contents'));
      const ul = el('ul');
      const topics = [...TOPICS.map((x) => x.id), 'shortcuts'];
      for (const id of topics) {
        const li = el('li');
        const a = /** @type {HTMLAnchorElement} */ (el('a', id === 'shortcuts' ? t('shortcuts.title') : t(`topic.${id}.title`)));
        a.href = `#help-${id}`;
        // a real fragment link would navigate the app window, so the click runs a command
        a.addEventListener('click', (e) => (e.preventDefault(), void commands.run('help.topic', id)));
        li.append(a);
        ul.append(li);
      }
      nav.append(ul);
      body.append(nav);
      for (const topic of TOPICS) {
        const h = el('h3', t(`topic.${topic.id}.title`));
        h.id = `help-${topic.id}`;
        body.append(h);
        for (let i = 1; i <= topic.paragraphs; i++) body.append(el('p', t(`topic.${topic.id}.p${i}`)));
      }
      const h = el('h3', t('shortcuts.title'));
      h.id = 'help-shortcuts';
      body.append(h, el('p', t('shortcuts.note'), 'dim'));
      const groups = shortcutGroups(list, (/** @type {string} */ k) => (i18n.has(k) ? i18n.t(k) : null));
      if (!groups.length) body.append(el('p', t('shortcuts.none')));
      for (const g of groups) {
        body.append(el('h4', t('shortcuts.area', { area: g.area })));
        const table = el('table');
        for (const r of g.rows) {
          const tr = el('tr');
          const keys = el('td');
          for (const k of r.keys) keys.append(el('kbd', k));
          tr.append(el('td', r.label), keys);
          table.append(tr);
        }
        body.append(table);
      }
    },
  });
  return {
    open: () => page.open(),
    close: () => page.close(),
    isOpen: () => page.isOpen(),
    el: page.el,
    scrollTo: (/** @type {string} */ id) => page.body.querySelector(`[id="help-${id}"]`)?.scrollIntoView?.({ block: 'start' }),
  };
}
