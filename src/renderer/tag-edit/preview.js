/* B26 batch tag editor: the preview of what will be written, file by file, before the user
   presses Write. Buttons run commands; the overlay only draws. */
import { el, cmdButton } from '../library/dom.js';

/** @param {{t: (k: string, p?: any) => string, commands: {run: (id: string, args?: unknown) => unknown}}} o */
export function createPreview(o) {
  const { t, commands } = o;
  /** @type {HTMLElement | null} */
  let root = null;
  return {
    isOpen: () => !!root,
    /** @param {import('../../shared/tag-edit/plan.js').PlanRow[]} rows */
    open(rows) {
      root ??= document.body.appendChild(el('div', 'tl-veil'));
      const card = el('div', 'tl-booklet te-preview');
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      const h = el('h2', null, t('tags:preview.title'));
      h.id = 'te-preview-h';
      card.setAttribute('aria-labelledby', h.id);
      card.addEventListener('keydown', (ev) => ev.key === 'Escape' && commands.run('tags.preview-close'));
      const write = rows.filter((r) => r.format && r.diff.length);
      const unsupported = rows.filter((r) => !r.format).length;
      const list = el('div', 'te-list');
      for (const r of write) {
        const item = el('div', 'te-file');
        item.appendChild(el('b', null, r.path.split(/[\\/]/).pop() || r.path));
        for (const d of r.diff) item.appendChild(el('div', 'te-diff', t('tags:preview.diff', { field: t(`library:field.${d.field}`), from: d.from || '—', to: d.to || t('tags:preview.removed') })));
        list.appendChild(item);
      }
      const sum = el('p', null, t('tags:preview.summary', { count: write.length, unsupported, same: rows.length - write.length - unsupported }));
      const bar = el('div', 'tl-bar');
      if (write.length) bar.appendChild(cmdButton(commands, t('tags:preview.write', { count: write.length }), 'tags.preview-write'));
      bar.appendChild(cmdButton(commands, t('tags:preview.cancel'), 'tags.preview-close'));
      card.append(h, sum, list, bar);
      root.replaceChildren(card);
      /** @type {HTMLElement} */ (bar.firstChild).focus();
    },
    close() {
      root?.remove();
      root = null;
    },
  };
}
