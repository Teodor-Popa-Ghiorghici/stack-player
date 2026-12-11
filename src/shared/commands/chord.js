/* Key chords: "Ctrl+Shift+K". A chord names the PHYSICAL key (KeyboardEvent.code), as the
   gift's 1-9 presets did: a layout where digits need Shift, or the numpad, still gives "1",
   and a binding keeps meaning the same key when the layout changes. */

export const MODS = /** @type {const} */ (['Ctrl', 'Alt', 'Shift', 'Meta']);

/* code -> key name, for codes whose name is not derived by rule below */
const CODE = /** @type {Record<string, string>} */ ({
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Escape: 'Escape',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  NumpadAdd: '+',
  NumpadSubtract: '-',
  NumpadMultiply: '*',
  NumpadDivide: '/',
  NumpadDecimal: '.',
  MediaPlayPause: 'MediaPlayPause',
  MediaTrackNext: 'MediaTrackNext',
  MediaTrackPrevious: 'MediaTrackPrevious',
  MediaStop: 'MediaStop',
});
const NAMES = new Set([...Object.values(CODE)]);
const MOD_CODES = /^(Control|Alt|Shift|Meta|OS|AltGraph|CapsLock|NumLock|ScrollLock|Fn)/;

/** Is `k` a key name a chord may end in? @param {string} k */
export function isKeyName(k) {
  return NAMES.has(k) || /^[A-Z0-9]$/.test(k) || /^F([1-9]|1[0-9]|2[0-4])$/.test(k);
}

/** The key name of a physical key, or null for a modifier or an unknown key. @param {string} code */
export function keyOfCode(code) {
  if (!code || MOD_CODES.test(code)) return null;
  let m = /^Key([A-Z])$/.exec(code) || /^(?:Digit|Numpad)([0-9])$/.exec(code);
  if (m) return m[1];
  m = /^F([0-9]{1,2})$/.exec(code);
  if (m) return isKeyName(code) ? code : null;
  return CODE[code] || null;
}

/** Key names from ev.key when the event carries no code (synthetic events, some IMEs). @param {string} key */
function keyOfKey(key) {
  if (!key) return null;
  if (key === ' ') return 'Space';
  if (key.length === 1)
    return isKeyName(key.toUpperCase()) ? key.toUpperCase() : NAMES.has(key) ? key : null;
  return isKeyName(key) ? key : null;
}

/**
 * The chord a key event makes, or null (a modifier alone, an unknown key).
 * @param {{code?: string, key?: string, ctrlKey?: boolean, altKey?: boolean, shiftKey?: boolean, metaKey?: boolean}} ev
 */
export function chordOf(ev) {
  const k = ev.code ? keyOfCode(ev.code) : keyOfKey(ev.key || '');
  if (!k) return null;
  const mods = [
    ev.ctrlKey && 'Ctrl',
    ev.altKey && 'Alt',
    ev.shiftKey && 'Shift',
    ev.metaKey && 'Meta',
  ];
  return [...mods.filter(Boolean), k].join('+');
}

/**
 * A chord written by hand ("ctrl+k", "Shift + Right") in canonical form, or null.
 * @param {string} s
 */
export function normalizeChord(s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (!t) return null;
  /* "+" alone or as the last key ("Ctrl++") is the plus key */
  const parts = t.endsWith('++')
    ? [...t.slice(0, -2).split('+'), '+']
    : t === '+'
      ? ['+']
      : t.split('+');
  const mods = new Set();
  let key = '';
  for (const raw of parts.map((p) => p.trim())) {
    const low = raw.toLowerCase();
    const mod = {
      ctrl: 'Ctrl',
      control: 'Ctrl',
      alt: 'Alt',
      option: 'Alt',
      shift: 'Shift',
      meta: 'Meta',
      super: 'Meta',
      win: 'Meta',
    }[low];
    if (mod) {
      mods.add(mod);
      continue;
    }
    if (key) return null;
    const alias = {
      left: 'ArrowLeft',
      right: 'ArrowRight',
      up: 'ArrowUp',
      down: 'ArrowDown',
      esc: 'Escape',
      return: 'Enter',
      del: 'Delete',
      space: 'Space',
      ' ': 'Space',
    }[low];
    key = alias || (raw.length === 1 ? raw.toUpperCase() : raw);
    if (!isKeyName(key)) return null;
  }
  if (!key) return null;
  return [...MODS.filter((m) => mods.has(m)), key].join('+');
}

/** @param {string} chord @returns {{mods: string[], key: string}} */
export function splitChord(chord) {
  const p = chord.endsWith('++') ? [...chord.slice(0, -2).split('+'), '+'] : chord.split('+');
  return { mods: p.slice(0, -1), key: p[p.length - 1] };
}

/* Electron accelerator names that differ from ours */
const ACCEL = /** @type {Record<string, string>} */ ({
  Ctrl: 'Control',
  Meta: 'Super',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  MediaTrackNext: 'MediaNextTrack',
  MediaTrackPrevious: 'MediaPreviousTrack',
  '+': 'Plus',
  Enter: 'Return',
});

/** The chord as an Electron globalShortcut accelerator. @param {string} chord */
export function chordToAccelerator(chord) {
  const { mods, key } = splitChord(chord);
  return [...mods, key].map((p) => ACCEL[p] || p).join('+');
}

/** True for chords that a text field needs for itself (no Ctrl, Alt or Meta). @param {string} chord */
export function isPlainChord(chord) {
  const { mods } = splitChord(chord);
  return !mods.some((m) => m !== 'Shift');
}
