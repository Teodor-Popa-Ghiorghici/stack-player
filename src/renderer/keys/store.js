/* The user's key bindings: keys.json read and written through the bridge (memory only
   when there is no bridge, as in a plain browser), and the keymap rebuilt from it and
   from the commands whenever either changes. Global hotkeys are handed to main here. */
import { buildKeymap } from '../../shared/commands/keymap.js';
import { chordToAccelerator } from '../../shared/commands/chord.js';
import {
  parseKeysFile,
  bind,
  resetOne,
  emptyKeysFile,
  globalList,
} from '../../shared/commands/keysfile.js';
import { createBus } from '../../contracts/events.js';

/** @typedef {import('../../shared/commands/keysfile.js').KeysFile} KeysFile */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   bridge: import('../bridge.js').Bridge}} o
 */
export function createKeyStore({ commands, settings, bridge }) {
  const io = bridge.keys;
  /** @type {KeysFile} */
  let file = emptyKeysFile();
  let km = buildKeymap([]);
  /** @type {string[]} */
  let refused = [];
  /** @type {import('../../contracts/events.js').Bus<{changed: {}}>} */
  const events = createBus();

  /* settings are readable only once load() runs (after the app's settings are ready) */
  let loaded = false;
  const keyed = () => commands.list().filter((c) => !c.hidden);
  function rebuild() {
    /* listing commands reads their toggled(), which may read settings: wait for load() */
    if (!loaded) return;
    km = buildKeymap(keyed(), file.keys);
    events.emit('changed', {});
  }
  /* a burst of registrations (the face's forty commands) rebuilds once */
  let queued = false;
  commands.events.on('changed', () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      rebuild();
      syncGlobal().catch(() => {});
    });
  });

  let globalSent = '';
  async function syncGlobal() {
    if (!loaded) return;
    const on = !!settings.get('keys.global');
    const list = on
      ? globalList(file, (id) => commands.has(id)).map((g) => ({
          accel: chordToAccelerator(g.chord),
          id: g.id,
        }))
      : [];
    const sig = JSON.stringify(list);
    if (!io || sig === globalSent) return;
    globalSent = sig;
    refused = await io.setGlobal(list);
    events.emit('changed', {});
  }

  /** @param {KeysFile} next */
  async function save(next) {
    file = next;
    rebuild();
    await syncGlobal();
    if (io) await io.save(file);
  }

  return {
    events,
    async load() {
      file = parseKeysFile(io ? await io.load() : null);
      loaded = true;
      rebuild();
      settings.subscribe('keys.global', () => void syncGlobal().catch(() => {}));
      await syncGlobal();
      if (io)
        io.onGlobal((id) => {
          commands.run(id).catch(() => {});
        });
    },
    keymap: () => km,
    file: () => file,
    /** accelerators the system would not give us */
    refused: () => refused,
    keyed,
    /** @param {string} id @param {string} chord */
    bindKey: (id, chord) => save(bind(file, 'keys', id, [chord])),
    /** @param {string} id @param {string} chord */
    bindGlobal: (id, chord) => save(bind(file, 'global', id, [chord])),
    /** @param {string} id @param {'keys' | 'global'} which */
    clear: (id, which) => save(bind(file, which, id, [])),
    /** @param {string} id */
    reset: (id) => save(resetOne(file, id)),
    resetAll: () => save(emptyKeysFile()),
  };
}
