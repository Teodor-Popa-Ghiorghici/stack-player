/* The labels area's own small screens: the right-click menu, the rename field and the
   language picker. Every button runs a command; every word is a labels: key. */

/**
 * @param {{host: HTMLElement, t: (k: string, p?: any) => string,
 *   run: (id: string, args?: any) => void}} o
 */
export function createLabelsView(o) {
  const { t } = o;
  const commands = { run: o.run };
  /** @type {HTMLElement | null} */
  let open = null;

  /** @param {string} tag @param {string} cls @param {string} [key] */
  const el = (tag, cls, key) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (key) {
      e.dataset.labelKey = key;
      e.textContent = t(key);
    }
    return e;
  };
  /** @param {string} key @param {string} id @param {any} [args] */
  const item = (key, id, args) => {
    const b = /** @type {HTMLButtonElement} */ (el('button', 'lbl-item', key));
    b.type = 'button';
    b.addEventListener('click', () => commands.run(id, args));
    return b;
  };
  /** @param {HTMLElement} box @param {number} [x] @param {number} [y] */
  function show(box, x, y) {
    close();
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.addEventListener('keydown', (ev) => ev.key === 'Escape' && commands.run('labels.close'));
    o.host.appendChild(box);
    if (x != null && y != null) {
      const r = box.getBoundingClientRect();
      box.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
      box.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
    } else box.classList.add('lbl-center');
    open = box;
    /** @type {HTMLElement | null} */ (box.querySelector('input, button'))?.focus();
  }
  function close() {
    open?.remove();
    open = null;
  }

  return {
    close,
    isOpen: () => !!open,
    /** @param {{key: string, x?: number, y?: number, renamed: boolean}} a */
    menu(a) {
      const box = el('div', 'lbl-menu');
      box.dataset.forKey = a.key;
      const head = el('div', 'lbl-head');
      head.textContent = t(a.key);
      box.append(head, item('labels:menu.rename', 'labels.rename', { key: a.key }));
      if (a.renamed) box.append(item('labels:menu.reset', 'labels.reset', a.key));
      box.append(item('labels:menu.language', 'labels.language'));
      show(box, a.x, a.y);
    },
    /** @param {{key: string, current: string, original: string, x?: number, y?: number}} a */
    rename(a) {
      const box = el('div', 'lbl-menu lbl-rename');
      const title = el('div', 'lbl-head', 'labels:rename.title');
      const field = /** @type {HTMLInputElement} */ (el('input', 'lbl-field'));
      field.value = a.current;
      field.maxLength = 80;
      field.setAttribute('aria-label', t('labels:rename.field'));
      const was = el('div', 'lbl-was');
      was.textContent = t('labels:rename.original', { text: a.original });
      field.addEventListener('keydown', (ev) => ev.key === 'Enter' && commands.run('labels.set', { key: a.key, name: field.value }));
      const row = el('div', 'lbl-row');
      row.append(item('labels:rename.ok', 'labels.set', { key: a.key, get name() { return field.value; } }), item('labels:rename.cancel', 'labels.close'));
      box.append(title, field, was, row);
      show(box, a.x, a.y);
      field.select();
    },
    /** @param {{langs: {code: string, name: string}[], current: string}} a */
    languages(a) {
      const box = el('div', 'lbl-menu lbl-langs');
      box.append(el('div', 'lbl-head', 'labels:language.title'));
      for (const l of a.langs) {
        const b = /** @type {HTMLButtonElement} */ (el('button', 'lbl-item'));
        b.type = 'button';
        b.lang = l.code;
        b.textContent = l.name;
        b.dataset.lang = l.code;
        if (l.code === a.current) b.setAttribute('aria-current', 'true');
        b.addEventListener('click', () => commands.run('labels.set-language', l.code));
        box.append(b);
      }
      box.append(item('labels:menu.resetAll', 'labels.reset-all'), item('labels:rename.cancel', 'labels.close'));
      show(box);
    },
  };
}
