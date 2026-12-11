/* Sandboxed preload (must be CommonJS). The renderer gets this explicit, frozen
   surface and nothing else. New areas add one namespace each, additively. */
const { contextBridge, ipcRenderer } = require('electron');

const cfg = ipcRenderer.sendSync('stack:app:config');

contextBridge.exposeInMainWorld(
  'stack',
  Object.freeze({
    version: cfg.version,
    platform: cfg.platform,
    /* the renderer installs window.__stack (src/contracts/testhook.js) only when true */
    testMode: cfg.testMode,
    quit: () => ipcRenderer.send('stack:app:quit'),
    log: (lvl, msg, data) => ipcRenderer.send('stack:log', lvl, String(msg), data),
    settings: Object.freeze({
      load: () => ipcRenderer.invoke('stack:settings:load'),
      save: (all) => ipcRenderer.invoke('stack:settings:save', all),
    }),
    /* B01: open requests, tray/media-key actions, session flush, window controls */
    shell: Object.freeze({
      listen: () => ipcRenderer.invoke('stack:shell:listen'),
      onOpen: (fn) => void ipcRenderer.on('stack:shell:open', (_e, p) => fn(p)),
      onAction: (fn) => void ipcRenderer.on('stack:shell:action', (_e, a) => fn(String(a))),
      onFlush: (fn) => void ipcRenderer.on('stack:shell:flush', () => fn()),
      flushed: () => ipcRenderer.send('stack:shell:flushed'),
      prefs: (p, labels) => ipcRenderer.send('stack:shell:prefs', p, labels),
      window: (what) => ipcRenderer.send('stack:shell:window', String(what)),
    }),
  }),
);
