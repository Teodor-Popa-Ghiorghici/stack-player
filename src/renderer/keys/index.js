/* Keys (B11): one keydown listener for the whole window. The chord of the physical key
   is looked up in the keymap and its command run; commands with a `when` run only while
   it holds (the face's keys while the face is in front). Plain keys are left to text
   fields; a chord with Ctrl, Alt or Meta works from anywhere (Ctrl+K in a search box). */
import { chordOf, isPlainChord, splitChord } from '../../shared/commands/chord.js';
import { match } from '../../shared/commands/keymap.js';
import { createKeyStore } from './store.js';
import { createKeysEditor } from './editor.js';

/** @param {EventTarget | null} t */
const typing = (t) => {
  const el = /** @type {HTMLElement | null} */ (t);
  if (!el || !el.tagName) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
};

/** @param {EventTarget | null} t */
const inModal = (t) => !!(/** @type {HTMLElement | null} */ (t)?.closest?.('[aria-modal="true"]'));

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   i18n: import('../../contracts/i18n.js').I18n,
 *   bridge: import('../bridge.js').Bridge, ready: Promise<unknown>}} o
 */
export function mountKeys(o) {
  const { commands, i18n } = o;
  const store = createKeyStore(o);
  const active = (/** @type {string} */ id) =>
    commands.active ? commands.active(id) : commands.has(id);
  /** set while the editor waits for a key; the keymap stands aside */
  const rec = { on: false };
  /** B22: (ev, chord) => true when the key is not the keymap's to take @type {Array<(ev: KeyboardEvent, chord: string) => boolean>} */
  const guards = [];

  /** The command a key event would run now, or null. @param {KeyboardEvent} ev */
  function resolve(ev) {
    if (rec.on || ev.defaultPrevented || ev.isComposing) return null;
    const chord = chordOf(ev);
    if (!chord) return null;
    /* plain keys belong to text fields, and to an open dialog (its buttons, its Tab order) */
    if (isPlainChord(chord) && (typing(ev.target) || inModal(ev.target))) return null;
    /* B22: a key the focused control needs itself (Tab, Space on a button, arrows on a slider) */
    if (guards.some((g) => g(ev, chord))) return null;
    const id = match(store.keymap(), chord, active);
    /* Shift+key with nothing of its own does what the key does, as the gift's face did */
    return (
      id || (chord.startsWith('Shift+') ? match(store.keymap(), chord.slice(6), active) : null)
    );
  }
  const failed = (/** @type {string} */ id) => (/** @type {any} */ e) =>
    console.error(`command ${id} failed: ${e?.message || e}`);
  document.addEventListener('keydown', (ev) => {
    const id = resolve(ev);
    if (id) ev.preventDefault();
    if (id) commands.run(id).catch(failed(id));
  });

  /** A chord as the user reads it: "Ctrl + K", "Space", "1". @param {string} chord */
  function label(chord) {
    const { mods, key } = splitChord(chord);
    const name = (/** @type {string} */ k) =>
      i18n.has(`commands:key.${k}`) ? i18n.t(`commands:key.${k}`) : k;
    return [...mods, key].map(name).join(' + ');
  }

  const editor = createKeysEditor({ commands, i18n, store, label, rec });

  commands.register({
    id: 'keys.edit',
    labelKey: 'commands:keys.edit',
    icon: 'keyboard',
    keys: ['Ctrl+,'],
    run: () => editor.open(),
  });
  commands.register({
    id: 'keys.close',
    labelKey: 'commands:keys.close',
    hidden: true,
    run: () => editor.close(),
  });
  commands.register({
    id: 'keys.global',
    labelKey: 'commands:keys.global',
    icon: 'keyboard',
    toggled: () => !!o.settings.get('keys.global'),
    run: () => o.settings.set('keys.global', !o.settings.get('keys.global')),
  });
  /* args: {id, which: 'keys' | 'global'}: the next key pressed becomes id's binding */
  commands.register({
    id: 'keys.record',
    labelKey: 'commands:keys.record',
    hidden: true,
    run: (a) => editor.record(a.id, a.which || 'keys'),
  });
  /* args: {id, which, chord}: what the recorder heard, or null to cancel */
  commands.register({
    id: 'keys.bind',
    labelKey: 'commands:keys.bind',
    hidden: true,
    run: async (a) => {
      editor.stopRecording();
      if (!a || !a.chord) return;
      await (a.which === 'global' ? store.bindGlobal(a.id, a.chord) : store.bindKey(a.id, a.chord));
    },
  });
  /* args: {id, which} */
  commands.register({
    id: 'keys.clear',
    labelKey: 'commands:keys.clear',
    hidden: true,
    run: (a) => store.clear(a.id, a.which || 'keys'),
  });
  /* args: a command id */
  commands.register({
    id: 'keys.reset',
    labelKey: 'commands:keys.reset',
    hidden: true,
    run: (id) => store.reset(id),
  });
  commands.register({
    id: 'keys.reset-all',
    labelKey: 'commands:keys.reset-all',
    icon: 'keyboard',
    run: () => store.resetAll(),
  });

  const loaded = o.ready.then(() => store.load());
  return { store, editor, label, resolve, loaded, guards };
}
