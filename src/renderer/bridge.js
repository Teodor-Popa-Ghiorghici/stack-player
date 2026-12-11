/* The preload's window.stack, typed, with a fallback so renderer modules can be
   loaded in a plain browser or a test page without Electron. */

/**
 * @typedef {object} Bridge
 * @property {string} version
 * @property {string} platform
 * @property {boolean} testMode
 * @property {() => void} quit
 * @property {(lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void} log
 * @property {import('../contracts/settings.js').SettingsBackend} settings
 * @property {KeysBridge} [keys]  B11
 * @property {ShellBridge} [shell]  B01; absent outside Electron
 * @property {import('../shared/library-model/client.js').LibraryBridge} [library]  B05
 * @property {{folder: () => Promise<string | null>}} [dialog]  B10: the system folder picker
 * @property {{load: () => Promise<unknown>, save: (all: unknown) => Promise<void>}} [labels]  B14: labels.json
 * @property {{open: () => Promise<string | null>, save: (kind: 'playlist' | 'listens', name: string) => Promise<string | null>}} [playlists]  B16: file pickers
 */

/**
 * @typedef {object} KeysBridge
 * @property {() => Promise<unknown>} load
 * @property {(all: unknown) => Promise<void>} save
 * @property {(list: {accel: string, id: string}[]) => Promise<string[]>} setGlobal  returns refused accels
 * @property {(fn: (id: string) => void) => () => void} onGlobal
 */
/**
 * @typedef {object} ShellBridge
 * @property {() => Promise<any[]>} listen   open requests queued before the renderer listened
 * @property {(fn: (p: any) => void) => void} onOpen
 * @property {(fn: (action: string) => void) => void} onAction   tray items, global media keys
 * @property {(fn: () => void) => void} onFlush   main is about to close the window
 * @property {() => void} flushed
 * @property {(prefs: Record<string, unknown>, labels: Record<string, string>) => void} prefs
 * @property {(what: 'minimize' | 'maximize' | 'close') => void} window
 */

/** @type {Bridge} */
export const bridge = /** @type {any} */ (globalThis).stack || {
  version: '0.0.0',
  platform: 'web',
  testMode: false,
  quit() {},
  log(/** @type {string} */ lvl, /** @type {string} */ msg) {
    console.log(`[${lvl}] ${msg}`);
  },
  settings: { load: async () => ({}), save: async () => {} },
};
