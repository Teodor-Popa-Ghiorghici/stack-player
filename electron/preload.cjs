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
    /* B11: keys.json and the optional global hotkeys */
    keys: Object.freeze({
      load: () => ipcRenderer.invoke('stack:keys:load'),
      save: (all) => ipcRenderer.invoke('stack:keys:save', all),
      setGlobal: (list) => ipcRenderer.invoke('stack:keys:global', list),
      onGlobal: (fn) => {
        const h = (_e, id) => fn(String(id));
        ipcRenderer.on('stack:keys:fired', h);
        return () => ipcRenderer.removeListener('stack:keys:fired', h);
      },
    }),
    /* B05: the music library service */
    library: Object.freeze({
      call: (method, ...args) => ipcRenderer.invoke('stack:library:call', method, args),
      cover: (id, size) => ipcRenderer.invoke('stack:library:cover', id, size),
      on: (fn) => {
        const h = (_e, event, data) => fn(event, data);
        ipcRenderer.on('stack:library:event', h);
        return () => ipcRenderer.off('stack:library:event', h);
      },
    }),
  }),
);
