/* The palette's overlay: a text field and the list under it. Every key and click in it
   becomes a palette command; the view only draws what index.js hands it. */

/** @param {KeyboardEvent} ev @returns {{id: string, args?: unknown} | null} */
function keyIntent(ev) {
  if (ev.isComposing || ev.keyCode === 229) return null;
  const k = ev.key;
  const id = {
    ArrowDown: 'palette.move',
    ArrowUp: 'palette.move',
    Enter: 'palette.choose',
    Escape: 'palette.close',
  }[k];
  if (!id) return null;
  ev.preventDefault();
  return { id, args: k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : undefined };
}

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, i18n: import('../../contracts/i18n.js').I18n}} o
 */
export function createPaletteView({ commands, i18n }) {
  const { t } = i18n;
  const root = document.createElement('div');
  root.className = 'ovl palette';
  root.hidden = true;
  const box = document.createElement('div');
  box.className = 'ovl-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'palette-input';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', 'palette-list');
  input.setAttribute('aria-expanded', 'true');
  const list = document.createElement('ul');
  list.className = 'palette-list';
  list.id = 'palette-list';
  list.setAttribute('role', 'listbox');
  box.append(input, list);
  root.append(box);
  document.body.appendChild(root);
  /** focus goes back where it was when the palette closes */
  /** @type {HTMLElement | null} */
  let before = null;

  input.addEventListener('input', () => commands.run('palette.query', input.value));
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    const c = keyIntent(ev);
    if (c) commands.run(c.id, c.args);
  });
  list.addEventListener('click', (ev) => {
    const li = /** @type {HTMLElement} */ (ev.target).closest('li[data-i]');
    if (li instanceof HTMLElement) commands.run('palette.choose', Number(li.dataset.i));
  });
  root.addEventListener('mousedown', (ev) => {
    if (ev.target === root) commands.run('palette.close');
  });

  /** @param {{q: string, sel: number, items: import('./sources.js').Item[]}} st */
  function render(st) {
    if (root.hidden) return;
    input.placeholder = t('commands:palette.placeholder');
    box.setAttribute('aria-label', t('commands:palette.open'));
    if (input.value !== st.q) input.value = st.q;
    const rows = st.items.map((it, i) => {
      const li = document.createElement('li');
      li.dataset.i = String(i);
      li.dataset.key = it.key;
      li.id = `palette-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === st.sel));
      const kind = document.createElement('span');
      kind.className = 'palette-kind';
      kind.textContent = t(`commands:palette.kind.${it.kind}`);
      const text = document.createElement('span');
      text.className = 'palette-text';
      text.textContent = it.text;
      li.append(kind, text);
      if (it.hint) {
        const h = document.createElement('span');
        h.className = 'palette-hint';
        h.textContent = it.hint;
        li.append(h);
      }
      return li;
    });
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'palette-empty';
      li.textContent = t('commands:palette.empty');
      rows.push(li);
    }
    list.replaceChildren(...rows);
    input.setAttribute('aria-activedescendant', st.items.length ? `palette-opt-${st.sel}` : '');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }

  return {
    render,
    open() {
      before = /** @type {HTMLElement | null} */ (document.activeElement);
      root.hidden = false;
      input.value = '';
      input.focus();
    },
    close() {
      if (root.hidden) return;
      root.hidden = true;
      before?.focus?.();
    },
    isOpen: () => !root.hidden,
  };
}
