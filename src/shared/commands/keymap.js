/* The keymap: each command's default keys, replaced per command by the user's own
   (keys.json). A chord held by two commands is a conflict: it is reported for the editor
   and, when pressed, goes to the command the user bound it to, else the first by id. */
import { normalizeChord } from './chord.js';

/** @typedef {{id: string, keys: string[], hidden?: boolean, scope?: string}} KeyedCommand */
/** @typedef {Record<string, string[]>} Overrides  id -> chords; [] unbinds; absent = defaults */

/**
 * @typedef {object} Keymap
 * @property {Map<string, string[]>} byId      every command, its effective chords
 * @property {Map<string, string[]>} byChord   chord -> command ids, preferred first
 * @property {Map<string, string[]>} conflicts chord -> ids, only chords held by more than one
 * @property {Set<string>} custom              ids whose keys are the user's, not the defaults
 */

/** @param {string[]} list */
const clean = (list) => {
  /** @type {string[]} */
  const out = [];
  for (const c of list || []) {
    const n = normalizeChord(c);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
};

/**
 * @param {KeyedCommand[]} commands
 * @param {Overrides} [overrides]
 * @returns {Keymap}
 */
export function buildKeymap(commands, overrides = {}) {
  /** @type {Keymap} */
  const km = { byId: new Map(), byChord: new Map(), conflicts: new Map(), custom: new Set() };
  const sorted = [...commands].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const c of sorted) {
    const own = Object.prototype.hasOwnProperty.call(overrides, c.id);
    if (own) km.custom.add(c.id);
    km.byId.set(c.id, clean(own ? overrides[c.id] : c.keys));
  }
  /* the user's bindings go first, so a key they chose wins over a default it shadows */
  for (const pass of [true, false])
    for (const [id, chords] of km.byId) {
      if (km.custom.has(id) !== pass) continue;
      for (const ch of chords) {
        const l = km.byChord.get(ch) || [];
        l.push(id);
        km.byChord.set(ch, l);
      }
    }
  /* B10: commands of two different scopes (the face, the library) never hear the same key
     at once, so sharing one is no conflict */
  const scope = new Map(sorted.map((c) => [c.id, c.scope]));
  for (const [ch, ids] of km.byChord) {
    const clash = ids.filter((id) => ids.some((o) => o !== id && (!scope.get(o) || !scope.get(id) || scope.get(o) === scope.get(id))));
    if (clash.length > 1) km.conflicts.set(ch, clash);
  }
  return km;
}

/**
 * The command a chord runs now: the first holder that is active (its `when`, its scope).
 * @param {Keymap} km @param {string | null} chord @param {(id: string) => boolean} [active]
 */
export function match(km, chord, active = () => true) {
  if (!chord) return null;
  for (const id of km.byChord.get(chord) || []) if (active(id)) return id;
  return null;
}

/** The other commands holding any of id's chords. @param {Keymap} km @param {string} id */
export function conflictsOf(km, id) {
  /** @type {{chord: string, ids: string[]}[]} */
  const out = [];
  for (const ch of km.byId.get(id) || []) {
    const ids = (km.conflicts.get(ch) || []).filter((x) => x !== id);
    if (ids.length) out.push({ chord: ch, ids });
  }
  return out;
}

/** Who already holds a chord, before it is bound to `id`. @param {Keymap} km @param {string} chord @param {string} id */
export function holdersOf(km, chord, id) {
  return (km.byChord.get(chord) || []).filter((x) => x !== id);
}
