/* The layout being worn and its history (B19). Every edit goes through edit(): the old
   document is remembered for undo, the new one is saved in layout.json under its preset,
   and `changed` tells the renderer and the edit panel. */
import { createBus } from '../../contracts/events.js';
import { emptyLayoutFile, parseLayoutFile, docFor, makeProfile } from '../../shared/layout/file.js';
import { preset, PRESET_IDS } from '../../shared/layout/presets.js';
import { emptyHistory, record, undo, redo } from '../../shared/layout/history.js';

/**
 * @param {{io?: {load: () => Promise<unknown>, save: (all: unknown) => Promise<void>}, log: (lvl: 'info' | 'warn', msg: string) => void}} o
 */
export function createLayoutStore(o) {
  let file = emptyLayoutFile();
  let doc = docFor(file);
  /** @type {import('../../shared/layout/history.js').History<import('../../shared/layout/doc.js').LayoutDoc>} */
  let hist = emptyHistory();
  /** @type {import('../../contracts/events.js').Bus<{changed: {why: string}}>} */
  const events = createBus();
  let saving = Promise.resolve();

  const save = () => {
    const copy = JSON.parse(JSON.stringify(file));
    saving = saving.then(() => o.io?.save(copy)).catch((e) => o.log('warn', `layout not saved: ${e?.message || e}`));
    return saving;
  };
  /** @param {import('../../shared/layout/doc.js').LayoutDoc} next @param {string} why */
  const wear = (next, why) => {
    doc = next;
    if (JSON.stringify(next) === JSON.stringify(preset(file.preset))) delete file.docs[file.preset];
    else file.docs[file.preset] = next;
    events.emit('changed', { why });
    return save();
  };

  return {
    events,
    async load() {
      file = parseLayoutFile(o.io ? await o.io.load() : null, { log: (m) => o.log('warn', m) });
      doc = docFor(file);
      hist = emptyHistory();
      events.emit('changed', { why: 'load' });
    },
    current: () => doc,
    presetId: () => file.preset,
    canUndo: () => hist.past.length > 0,
    canRedo: () => hist.future.length > 0,
    /** @param {(d: import('../../shared/layout/doc.js').LayoutDoc) => import('../../shared/layout/doc.js').LayoutDoc} fn @param {string} why */
    edit(fn, why) {
      const next = fn(doc);
      hist = record(hist, doc);
      return wear(next, why);
    },
    undo() {
      const r = undo(hist, doc);
      if (!r) return saving;
      hist = r.h;
      return wear(r.doc, 'undo');
    },
    redo() {
      const r = redo(hist, doc);
      if (!r) return saving;
      hist = r.h;
      return wear(r.doc, 'redo');
    },
    /** @param {string} id */
    setPreset(id) {
      if (!PRESET_IDS.includes(id)) throw new Error(`no layout ${id}`);
      file.preset = id;
      doc = docFor(file);
      hist = emptyHistory();
      events.emit('changed', { why: 'preset' });
      return save();
    },
    /** The worn preset as it comes; undoable. */
    resetAll() {
      hist = record(hist, doc);
      return wear(/** @type {any} */ (preset(file.preset)), 'reset-all');
    },
    presetDoc: () => /** @type {import('../../shared/layout/doc.js').LayoutDoc} */ (preset(file.preset)),
    profiles: () => Object.values(file.profiles),
    /** @param {string} name @param {{theme: string, keys?: unknown}} now */
    saveProfile(name, now) {
      const p = makeProfile(name, { ...now, preset: file.preset, doc });
      file.profiles[p.name] = p;
      events.emit('changed', { why: 'profile' });
      return save().then(() => p);
    },
    /** Wears a profile's layout and returns it, for the theme and keys. @param {string} name */
    applyProfile(name) {
      const p = file.profiles[name];
      if (!p) throw new Error(`no profile ${name}`);
      file.preset = p.preset;
      hist = record(emptyHistory(), doc);
      void wear(JSON.parse(JSON.stringify(p.doc)), 'profile');
      return p;
    },
    /** @param {string} name */
    removeProfile(name) {
      delete file.profiles[name];
      events.emit('changed', { why: 'profile' });
      return save();
    },
    flushed: () => saving,
  };
}
