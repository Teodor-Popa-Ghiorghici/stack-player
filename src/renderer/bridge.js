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
 */

/**
 * @typedef {object} KeysBridge
 * @property {() => Promise<unknown>} load
 * @property {(all: unknown) => Promise<void>} save
 * @property {(list: {accel: string, id: string}[]) => Promise<string[]>} setGlobal  returns refused accels
 * @property {(fn: (id: string) => void) => () => void} onGlobal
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
