/* Edit mode (B19): the wrench. While it is on, a press on any button selects it instead
   of running it, every button can be dragged to another toolbar (or onto the face, for
   the face's own buttons), the borders between panels can be dragged, and a side panel
   changes the selected button, lists the tray and holds undo, redo, reset and profiles.
   Every change is a `layout.*` command; this file only tracks the pointer. */
import { createEditPanel } from './panel.js';
import { FACE_SLOTS } from '../../shared/layout/slots.js';

const BTN = 'application/x-stack-button';
const CMD = 'application/x-stack-command';

/** @param {any} api  the layout area (src/renderer/layout/index.js) */
export function createEditMode(api) {
  const { app, t, face } = api;
  /* a command that cannot run leaves a note (layout.*) or nothing; never a thrown handler */
  const commands = { ...api.commands, run: (/** @type {string} */ id, /** @type {any} */ args = undefined) => api.commands.run(id, args).catch(() => undefined) };
  let editing = false;
  /** @type {string | null} */
  let selected = null;

  const wrench = document.createElement('button');
  wrench.className = 'em-wrench';
  wrench.dataset.labelKey = 'layout:wrench.label';
  wrench.textContent = t('layout:wrench.label');
  wrench.title = t('layout:wrench.title');
  wrench.addEventListener('click', () => commands.run('layout.edit'));
  app.appendChild(wrench);

  const toast = document.createElement('div');
  toast.className = 'em-toast';
  toast.setAttribute('role', 'status');
  document.body.appendChild(toast);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let toastT;

  const slots = document.createElement('div');
  slots.className = 'em-slots';
  const panel = createEditPanel({ api, commands, selected: () => selected });

  /* the face's buttons as handles over the canvas, while the rack is worn */
  function placeSlots() {
    slots.replaceChildren();
    if (!editing || !api.view.rackMode()) return slots.remove();
    const r = face.cv.getBoundingClientRect(), k = r.width / 480;
    if (r.width < 8) return;
    Object.assign(slots.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    slots.dataset.bar = 'face';
    for (const b of face.buttons()) {
      if (!FACE_SLOTS[b.id]) continue;
      const h = document.createElement('div');
      h.className = 'em-slot' + (b.id === selected ? ' sel' : '');
      h.dataset.button = b.id;
      h.draggable = true;
      Object.assign(h.style, { left: `${b.x * k}px`, top: `${b.y * k}px`, width: `${b.w * k}px`, height: `${b.h * k}px` });
      h.addEventListener('click', () => commands.run('layout.select', b.id));
      slots.appendChild(h);
    }
    document.body.appendChild(slots);
  }

  function mark() {
    app.classList.toggle('lay-editing', editing);
    wrench.classList.toggle('on', editing);
    wrench.setAttribute('aria-pressed', String(editing));
    for (const el of app.querySelectorAll('.lay-btn')) {
      const b = /** @type {HTMLElement} */ (el);
      b.draggable = editing;
      b.classList.toggle('sel', editing && b.dataset.button === selected);
    }
    /* the face draws a frame before its buttons can be measured */
    requestAnimationFrame(() => requestAnimationFrame(placeSlots));
  }
  app.addEventListener('layout:rendered', () => (app.appendChild(wrench), mark(), editing && panel.draw()));
  new ResizeObserver(() => editing && requestAnimationFrame(placeSlots)).observe(app);

  /* ---- dragging buttons (ui-only bookkeeping; the drop runs a command) ---- */
  // ui-only: what is being dragged
  document.addEventListener('dragstart', (ev) => {
    const el = /** @type {HTMLElement} */ (ev.target);
    if (!editing || !ev.dataTransfer) return;
    if (el.dataset?.button) ev.dataTransfer.setData(BTN, el.dataset.button);
    else if (el.dataset?.cmd && el.classList.contains('em-chip')) ev.dataTransfer.setData(CMD, el.dataset.cmd);
    ev.dataTransfer.effectAllowed = 'move';
  });
  const barAt = (/** @type {EventTarget | null} */ el) => /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (el)?.closest?.('[data-bar]'));
  document.addEventListener('dragover', (ev) => {
    if (editing && barAt(ev.target)) ev.preventDefault();
  });
  // ui-only: works out the toolbar and place, then runs layout.move or layout.add
  document.addEventListener('drop', (ev) => {
    const bar = barAt(ev.target);
    if (!editing || !bar || !ev.dataTransfer) return;
    ev.preventDefault();
    const index = indexAt(bar, ev.clientX, ev.clientY);
    const id = ev.dataTransfer.getData(BTN), cmd = ev.dataTransfer.getData(CMD);
    if (id) commands.run('layout.move', { id, bar: bar.dataset.bar, index });
    else if (cmd) commands.run('layout.add', { cmd, bar: bar.dataset.bar, index });
  });

  /* ---- dragging a border between panels ---- */
  // ui-only: follows the pointer, then runs layout.resize
  app.addEventListener('pointerdown', (ev) => {
    const g = /** @type {HTMLElement} */ (ev.target).closest?.('.lay-gutter');
    if (!editing || !g) return;
    const el = /** @type {HTMLElement} */ (g);
    const row = el.classList.contains('lay-gutter-row'), from = row ? ev.clientX : ev.clientY;
    el.setPointerCapture(ev.pointerId);
    const up = (/** @type {PointerEvent} */ e) => {
      el.removeEventListener('pointerup', up);
      const d = (row ? e.clientX : e.clientY) - from, span = Number(el.dataset.span) || 1;
      if (Math.abs(d) > 2) commands.run('layout.resize', { path: JSON.parse(el.dataset.path || '[]'), i: Number(el.dataset.i), share: d / span });
    };
    // ui-only: the end of the drag above
    el.addEventListener('pointerup', up);
  });

  return {
    editing: () => editing,
    /** @param {boolean} on */
    setEditing(on) {
      editing = !!on;
      if (!editing) selected = null;
      panel.show(editing);
      mark();
    },
    /** @param {string | null} id */
    select(id) {
      selected = id;
      mark();
      panel.draw();
    },
    /** @param {string} key @param {any} [p] */
    note(key, p) {
      toast.textContent = t(key, p);
      toast.classList.add('on');
      clearTimeout(toastT);
      toastT = setTimeout(() => toast.classList.remove('on'), 3000);
    },
  };
}

/** Where a drop lands among a bar's buttons. @param {HTMLElement} bar @param {number} x @param {number} y */
function indexAt(bar, x, y) {
  if (bar.dataset.bar === 'face') return undefined;
  const items = [...bar.querySelectorAll('.lay-btn')];
  const col = bar.classList.contains('lay-bar-col');
  const i = items.findIndex((el) => {
    const r = el.getBoundingClientRect();
    return col ? y < r.top + r.height / 2 : x < r.left + r.width / 2;
  });
  return i < 0 ? items.length : i;
}
