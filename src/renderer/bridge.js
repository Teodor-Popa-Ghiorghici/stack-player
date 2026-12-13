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
 * @property {ThemeBridge} [theme]  B18: the user's themes
 * @property {{open: () => Promise<string | null>, save: (kind: 'playlist' | 'listens', name: string) => Promise<string | null>}} [playlists]  B16: file pickers
 * @property {{load: () => Promise<unknown>, save: (all: unknown) => Promise<void>}} [layout]  B19: layout.json
 * @property {{zoom: (factor: number) => void}} [a11y]  B22: the UI scale
 * @property {{find: (track: {path: string, artist?: string, title?: string, duration?: number}) => Promise<import('../main/lyrics/find.js').Found>, offset: (p: {path: string, file?: string, ms: number}) => Promise<void>}} [lyrics]  B13
 * @property {import('./mini/link.js').MiniBridge & {onState: (fn: (s: any) => void) => () => void, onShown: (fn: (v: boolean) => void) => () => void, ready: () => void, command: (id: string) => void}} [mini]  B21: the mini player
 * @property {import('./lyrics-tools/api.js').LyricsToolsBridge} [lyricstools]  B15: save, .lrc import, synced check, clipboard
 * @property {import('./engine/native/voices.js').OutputBridge} [output]  B20: native output (stack-out)
 * @property {import('./looks/index.js').LooksBridge} [looks]  B26: community themes folder, .wsz skins
 * @property {{licence: (id: string) => Promise<{text: string, file: string, packaged: boolean} | null>, folder: () => Promise<string>}} [about]  B24: licence texts and the install folder
 */

/**
 * @typedef {{ok: boolean, id?: string, json?: string, images?: Record<string, Uint8Array>, errors?: import('../shared/theme/schema.js').ThemeError[]}} ThemeResult
 * @typedef {object} ThemeBridge
 * @property {() => Promise<ThemeResult[]>} list
 * @property {(bytes: Uint8Array) => Promise<ThemeResult>} install
 * @property {(path: string) => Promise<ThemeResult>} installPath
 * @property {(p: {id: string, json: string, images?: Record<string, Uint8Array>}) => Promise<ThemeResult>} save
 * @property {(id: string) => Promise<void>} remove
 * @property {(p: {id: string, json: string, images?: Record<string, Uint8Array>, label?: string}) => Promise<string | null>} exportTheme
 * @property {(label?: string) => Promise<ThemeResult | null>} importDialog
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
 * @property {(on: boolean) => void} [playing]  B24: for the taskbar's play/pause button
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
