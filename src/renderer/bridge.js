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
