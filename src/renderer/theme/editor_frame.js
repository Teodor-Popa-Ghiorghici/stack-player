/* The editor's overlay and its one set of listeners: a click on [data-cmd] runs that
   command; a pick from a select with data-cmd runs it with the value; an input with
   data-edit runs theme.edit; Escape closes; Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) undo and
   redo while focus is not in a text field. */
import { el } from './editor_fields.js';
import { solid } from '../../shared/theme/contrast.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, t: (k: string, p?: any) => string}} o
 */
export function createEditorFrame(o) {
  const { commands } = o;
  const root = el('div', 'ovl th-editor');
  root.hidden = true;
  const box = el('div', 'ovl-box th-box');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', o.t('theme:editor.title'));
  root.append(box);
  document.body.append(root);

  /** @param {string} text @param {string} cmd @param {unknown} [args] @param {boolean} [disabled] */
  const btn = (text, cmd, args, disabled) => {
    const b = /** @type {HTMLButtonElement} */ (el('button', 'ovl-btn', text));
    b.type = 'button';
    b.dataset.cmd = cmd;
    if (args !== undefined) b.dataset.args = JSON.stringify(args);
    b.disabled = !!disabled;
    return b;
  };
  /** @param {any[]} path @param {Array<[string, string]>} options @param {string} value */
  const select = (path, options, value) => {
    const s = /** @type {HTMLSelectElement} */ (el('select', 'th-in'));
    s.dataset.edit = JSON.stringify(path);
    s.dataset.as = 'text';
    for (const [v, words] of options) {
      const op = /** @type {HTMLOptionElement} */ (el('option', '', words));
      op.value = v;
      s.append(op);
    }
    s.value = value;
    return s;
  };
  const fields = (/** @type {any[]} */ path) => /** @type {NodeListOf<HTMLInputElement>} */ (box.querySelectorAll(`[data-edit='${JSON.stringify(path)}']`));

  /** @param {Event} ev */
  const editOf = (ev) => {
    const i = /** @type {HTMLInputElement} */ (ev.target);
    if (!i?.dataset?.edit) return null;
    const raw = i.value;
    let value = i.dataset.as === 'num' ? Number(raw) : raw;
    /* a colour well answers #rrggbb; keep the field's alpha if it had one */
    if (i.type === 'color') { const hex = [...fields(JSON.parse(i.dataset.edit))].find((f) => f.type === 'text'); if (hex && hex.value.length === 9) value = raw + hex.value.slice(7); }
    return { path: JSON.parse(i.dataset.edit), value, live: ev.type === 'input' };
  };
  /* what an event stands for: a command and its arguments, or null */
  /** @param {Event} ev */
  const clickIntent = (ev) => {
    const b = /** @type {HTMLElement | null} */ (ev.target)?.closest?.('button[data-cmd]');
    return b instanceof HTMLElement && b.dataset.cmd ? { id: b.dataset.cmd, args: b.dataset.args ? JSON.parse(b.dataset.args) : undefined } : null;
  };
  /** @param {Event} ev */
  const changeIntent = (ev) => {
    const s = /** @type {HTMLSelectElement} */ (ev.target);
    if (s.dataset?.cmd) return { id: s.dataset.cmd, args: s.value };
    const a = editOf(ev);
    return a ? { id: 'theme.edit', args: a } : null;
  };
  /* colour wells and sliders preview while dragging; typed text waits for change */
  /** @param {Event} ev */
  const inputIntent = (ev) => {
    const i = /** @type {HTMLInputElement} */ (ev.target);
    const a = i.type === 'color' || i.type === 'range' ? editOf(ev) : null;
    return a ? { id: 'theme.edit', args: a } : null;
  };
  /** @param {KeyboardEvent} ev */
  const keyIntent = (ev) => {
    if (root.hidden) return null;
    const typing = /** @type {HTMLElement} */ (ev.target)?.matches?.('input[type=text], input[type=number]');
    const mod = (ev.ctrlKey || ev.metaKey) && !typing;
    const id = ev.key === 'Escape' ? 'theme.close' : mod && ev.code === 'KeyZ' ? (ev.shiftKey ? 'theme.redo' : 'theme.undo') : mod && ev.code === 'KeyY' ? 'theme.redo' : '';
    if (!id) return null;
    ev.preventDefault();
    ev.stopPropagation();
    return { id, args: undefined };
  };
  box.addEventListener('click', (ev) => {
    const c = clickIntent(ev);
    if (c) commands.run(c.id, c.args);
  });
  box.addEventListener('change', (ev) => {
    const c = changeIntent(ev);
    if (c) commands.run(c.id, c.args);
  });
  box.addEventListener('input', (ev) => {
    const c = inputIntent(ev);
    if (c) commands.run(c.id, c.args);
  });
  root.addEventListener('mousedown', (ev) => {
    if (ev.target === root) commands.run('theme.close');
  });
  /* capture: Escape and undo here belong to the editor, not to the screen behind it */
  window.addEventListener('keydown', (ev) => {
    const c = keyIntent(ev);
    if (c) commands.run(c.id);
  }, true);

  return {
    root, box, btn, select,
    /** @param {any[]} path @param {boolean} ok */
    mark(path, ok) { for (const f of fields(path)) f.setAttribute('aria-invalid', String(!ok)); },
    /** the same value in the well and its hex field @param {any[]} path @param {any} value */
    sync(path, value) {
      for (const f of fields(path)) {
        if (document.activeElement === f) continue;
        f.value = f.type === 'color' ? solid(String(value)) : String(value);
      }
      fields(path)[0]?.closest('.th-row')?.classList.add('th-set');
    },
    /** @param {boolean} undo @param {boolean} redo */
    history(undo, redo) {
      const u = /** @type {HTMLButtonElement | null} */ (box.querySelector('[data-cmd="theme.undo"]'));
      const r = /** @type {HTMLButtonElement | null} */ (box.querySelector('[data-cmd="theme.redo"]'));
      if (u) u.disabled = !undo;
      if (r) r.disabled = !redo;
    },
    show() { root.hidden = false; setTimeout(() => /** @type {HTMLElement | null} */ (box.querySelector('.th-pick'))?.focus(), 0); },
    hide() { root.hidden = true; },
  };
}
