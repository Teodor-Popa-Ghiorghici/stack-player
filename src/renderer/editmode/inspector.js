/* The selected button (B19): its words, what a press and a right-click run, a short
   sequence, its shape, fill, texture, icon and width, where it sits; hide and reset. */
import { SHAPES, FILLS, TEXTURES, ICONS, shownBars, whereIs } from '../../shared/layout/doc.js';
import { el, select } from './dom.js';

/** @param {HTMLElement} root @param {{api: any, commands: any, id: string, doc: any}} o */
export function drawInspector(root, o) {
  const { api, commands, id, doc } = o;
  const { t } = api;
  const b = doc.buttons[id];
  const box = el('div', { cls: 'em-insp', testid: 'em-inspector' }, t);
  box.dataset.button = id;
  const set = (/** @type {Record<string, any>} */ patch) => commands.run('layout.set', { id, patch });

  /* the words: renamed through labels.json, so they win in every language */
  const lab = document.createElement('label');
  lab.className = 'em-field';
  lab.appendChild(el('span', { key: 'layout:field.label' }, t));
  const input = document.createElement('input');
  input.dataset.testid = 'em-label';
  input.value = api.bars.words(id, b);
  input.addEventListener('change', () => commands.run('layout.relabel', { id, name: input.value }));
  lab.appendChild(input);
  box.appendChild(lab);

  const cmds = commands.list().filter((/** @type {any} */ c) => !c.hidden || c.id === b.cmd);
  /** @type {[string, string][]} */
  const opts = cmds.map((/** @type {any} */ c) => [c.id, t(c.labelKey)]);
  /** @type {[string, string][]} */
  const none = [['', t('layout:field.none')]];
  box.appendChild(select({ label: t('layout:field.cmd'), testid: 'em-cmd', value: b.cmd, options: opts,
    change: (v) => set({ cmd: v, seq: b.seq?.length ? [v, ...b.seq.slice(1)] : null }) }));
  box.appendChild(select({ label: t('layout:field.alt'), testid: 'em-alt', value: b.alt || '', options: [[...none[0]], ...opts], change: (v) => set({ alt: v }) }));
  /* a short sequence: the command, then up to two more */
  const then = (b.seq || []).slice(1);
  for (const k of [0, 1])
    box.appendChild(select({ label: t('layout:field.then'), testid: `em-then-${k}`, value: then[k] || '', options: [[...none[0]], ...opts],
      change: (v) => {
        const next = [...then];
        next[k] = v;
        const seq = [b.cmd, ...next.filter(Boolean)];
        set({ seq: seq.length > 1 ? seq : null });
      } }));

  const look = (/** @type {string} */ field, /** @type {string[]} */ list) =>
    select({ label: t(`layout:field.${field}`), testid: `em-${field}`, value: b[field] || '',
      options: [[...none[0]], ...list.map((v) => /** @type {[string, string]} */ ([v, t(`layout:${field}.${v}`)]))], change: (v) => set({ [field]: v }) });
  box.appendChild(look('shape', SHAPES));
  box.appendChild(look('fill', FILLS));
  box.appendChild(look('texture', TEXTURES));
  box.appendChild(look('icon', ICONS.filter((i) => i !== 'none')));

  const wl = document.createElement('label');
  wl.className = 'em-field';
  wl.appendChild(el('span', { key: 'layout:field.width' }, t));
  const w = document.createElement('input');
  w.type = 'number'; w.min = '16'; w.max = '400'; w.value = b.w ? String(b.w) : '';
  w.addEventListener('change', () => commands.run('layout.set', { id, patch: { w: w.value ? Number(w.value) : null } }));
  wl.appendChild(w);
  box.appendChild(wl);

  /* where it sits: a toolbar shown in this layout, or the tray */
  const at = whereIs(doc, id);
  const bars = shownBars(doc).filter((x) => x !== 'face' || b.slot);
  box.appendChild(select({ label: t('layout:field.where'), testid: 'em-where', value: at ? at.bar : '',
    options: [['', t('layout:bar.tray')], ...bars.map((x) => /** @type {[string, string]} */ ([x, t(`layout:bar.${['face', 'chin', 'main'].includes(x) ? x : 'other'}`, { id: x })]))],
    change: (v) => commands.run(v ? 'layout.move' : 'layout.hide', v ? { id, bar: v } : id) }));

  const row = el('div', { cls: 'em-row' }, t);
  row.appendChild(el('button', { key: 'layout:edit.hide', testid: 'em-hide', disabled: !at, click: () => commands.run('layout.hide', id) }, t));
  row.appendChild(el('button', { key: 'layout:edit.reset', testid: 'em-reset', click: () => commands.run('layout.reset-button', id) }, t));
  box.appendChild(row);
  root.appendChild(box);
}
