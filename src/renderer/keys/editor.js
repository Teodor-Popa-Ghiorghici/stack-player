/* Settings > Keys (B11): every command with its keys, a recorder for a new one, the
   global hotkey beside it, conflict warnings, reset one and reset all. It opens as an
   overlay until a settings screen exists to hold it (mount(host) puts it anywhere). Its
   buttons carry the command they run in data-cmd; one click handler runs it. */
import { conflictsOf } from '../../shared/commands/keymap.js';
import { chordOf, chordToAccelerator } from '../../shared/commands/chord.js';
import { globalOf } from '../../shared/commands/keysfile.js';

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   i18n: import('../../contracts/i18n.js').I18n,
 *   store: ReturnType<typeof import('./store.js').createKeyStore>,
 *   label: (chord: string) => string, rec: {on: boolean}}} o
 */
export function createKeysEditor({ commands, i18n, store, label, rec }) {
  const { t } = i18n;
  /** @type {{id: string, which: string} | null} */
  let recording = null;
  const root = document.createElement('div');
  root.className = 'ovl keys-editor';
  root.hidden = true;
  const box = document.createElement('div');
  box.className = 'ovl-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  root.appendChild(box);

  /** @param {string} tag @param {string} [cls] @param {string} [text] */
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  /** @param {string} text @param {string} cmd @param {unknown} [args] */
  const btn = (text, cmd, args) => {
    const b = /** @type {HTMLButtonElement} */ (el('button', 'ovl-btn', text));
    b.type = 'button';
    b.dataset.cmd = cmd;
    if (args !== undefined) b.dataset.args = JSON.stringify(args);
    return b;
  };

  function render() {
    if (root.hidden) return;
    const km = store.keymap();
    const file = store.file();
    const refused = new Set(store.refused());
    box.setAttribute('aria-label', t('commands:keys.title'));
    const head = el('header', 'ovl-head');
    head.append(el('h2', '', t('commands:keys.title')));
    const glob = btn(
      t(
        commands.get('keys.global')?.toggled ? 'commands:keys.globalOn' : 'commands:keys.globalOff',
      ),
      'keys.global',
    );
    glob.setAttribute('aria-pressed', String(!!commands.get('keys.global')?.toggled));
    head.append(
      glob,
      btn(t('commands:keys.reset-all'), 'keys.reset-all'),
      btn(t('commands:keys.close'), 'keys.close'),
    );
    const table = el('table', 'keys-table');
    const hr = el('tr');
    for (const k of ['colCommand', 'colKeys', 'colGlobal', 'colReset'])
      hr.append(el('th', '', t(`commands:keys.${k}`)));
    table.append(hr);
    for (const c of store.keyed()) {
      const tr = el('tr');
      tr.dataset.id = c.id;
      const name = el('td', 'keys-name', t(c.labelKey));
      for (const x of conflictsOf(km, c.id))
        name.append(
          el(
            'div',
            'keys-conflict',
            t('commands:keys.conflict', {
              key: label(x.chord),
              other: x.ids.map((i) => t(commands.get(i)?.labelKey || i)).join(', '),
            }),
          ),
        );
      const keys = el('td', 'keys-keys');
      for (const ch of km.byId.get(c.id) || []) keys.append(el('kbd', 'keys-chip', label(ch)));
      const isRec = (/** @type {string} */ w) =>
        recording && recording.id === c.id && recording.which === w;
      keys.append(
        isRec('keys')
          ? el('span', 'keys-rec', t('commands:keys.press'))
          : btn(t('commands:keys.change'), 'keys.record', { id: c.id, which: 'keys' }),
      );
      if ((km.byId.get(c.id) || []).length)
        keys.append(btn(t('commands:keys.clear'), 'keys.clear', { id: c.id, which: 'keys' }));
      const gl = el('td', 'keys-global');
      for (const ch of globalOf(file, c.id)) {
        const chip = el('kbd', 'keys-chip', label(ch));
        if (refused.has(chordToAccelerator(ch)))
          chip.append(el('span', 'keys-refused', t('commands:keys.refused')));
        gl.append(chip);
      }
      gl.append(
        isRec('global')
          ? el('span', 'keys-rec', t('commands:keys.press'))
          : btn(t('commands:keys.change'), 'keys.record', { id: c.id, which: 'global' }),
      );
      const rs = el('td');
      if (km.custom.has(c.id) || Object.prototype.hasOwnProperty.call(file.global, c.id))
        rs.append(btn(t('commands:keys.reset'), 'keys.reset', c.id));
      tr.append(name, keys, gl, rs);
      table.append(tr);
    }
    const scroll = el('div', 'ovl-scroll');
    scroll.append(table);
    const top = box.querySelector('.ovl-scroll')?.scrollTop || 0;
    box.replaceChildren(head, scroll);
    scroll.scrollTop = top;
  }

  /** The command a click in the editor stands for. @param {EventTarget | null} target */
  const intentOf = (target) => {
    const b = /** @type {HTMLElement | null} */ (target)?.closest?.('[data-cmd]');
    if (!(b instanceof HTMLElement) || !b.dataset.cmd) return null;
    return { id: b.dataset.cmd, args: b.dataset.args ? JSON.parse(b.dataset.args) : undefined };
  };
  box.addEventListener('click', (ev) => {
    const c = intentOf(ev.target);
    if (c) commands.run(c.id, c.args);
  });
  /* a click on the dimmed backdrop closes */
  root.addEventListener('mousedown', (ev) => {
    if (ev.target === root) commands.run('keys.close');
  });

  /** What a key does while the editor is open: the recorder's key, or Escape to close. @param {KeyboardEvent} ev */
  function take(ev) {
    if (root.hidden) return null;
    if (recording) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.code === 'Escape' && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.metaKey)
        return { id: 'keys.bind', args: null };
      const chord = chordOf(ev);
      return chord ? { id: 'keys.bind', args: { ...recording, chord } } : null;
    }
    if (ev.key !== 'Escape') return null;
    ev.preventDefault();
    ev.stopPropagation();
    return { id: 'keys.close' };
  }
  /* capture: the recorder hears the key before the keymap or any field does */
  window.addEventListener(
    'keydown',
    (ev) => {
      const c = take(ev);
      if (c) commands.run(c.id, c.args);
    },
    true,
  );

  store.events.on('changed', render);
  commands.events.on('ran', (e) => {
    if (e.id === 'keys.global') render();
  });
  document.body.appendChild(root);

  return {
    root,
    open() {
      root.hidden = false;
      render();
      /** @type {HTMLElement | null} */ (box.querySelector('[data-cmd="keys.close"]'))?.focus();
    },
    close() {
      this.stopRecording();
      root.hidden = true;
    },
    /** @param {string} id @param {string} which */
    record(id, which) {
      recording = { id, which };
      rec.on = true;
      render();
    },
    stopRecording() {
      recording = null;
      rec.on = false;
      render();
    },
    isOpen: () => !root.hidden,
  };
}
