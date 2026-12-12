/* Sandboxed preload (must be CommonJS). The renderer gets this explicit, frozen
   surface and nothing else. New areas add one namespace each, additively. */
const { contextBridge, ipcRenderer } = require('electron');
const { webFrame } = require('electron');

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
    /* B01: open requests, tray/media-key actions, session flush, window controls */
    shell: Object.freeze({
      listen: () => ipcRenderer.invoke('stack:shell:listen'),
      onOpen: (fn) => void ipcRenderer.on('stack:shell:open', (_e, p) => fn(p)),
      onAction: (fn) => void ipcRenderer.on('stack:shell:action', (_e, a) => fn(String(a))),
      onFlush: (fn) => void ipcRenderer.on('stack:shell:flush', () => fn()),
      flushed: () => ipcRenderer.send('stack:shell:flushed'),
      prefs: (p, labels) => ipcRenderer.send('stack:shell:prefs', p, labels),
      window: (what) => ipcRenderer.send('stack:shell:window', String(what)),
      /* B24: the playing state, for the taskbar's play/pause button */
      playing: (on) => ipcRenderer.send('stack:shell:playing', !!on),
    }),
    /* B10: the system folder picker */
    dialog: Object.freeze({
      folder: () => ipcRenderer.invoke('stack:dialog:folder'),
    }),
    /* B09: decode service. open() answers with a MessagePort posted to the page
       ({stackDecodePort: id}), since a port cannot cross contextBridge as a return value */
    decode: Object.freeze({
      config: () => ipcRenderer.sendSync('stack:decode:config'),
      open: (id, req) => ipcRenderer.send('stack:decode:open', String(id), req),
      peaks: (req, buckets) => ipcRenderer.invoke('stack:decode:peaks', req, buckets),
    }),
    /* B14: labels.json, the personal label overlay */
    labels: Object.freeze({
      load: () => ipcRenderer.invoke('stack:labels:load'),
      save: (all) => ipcRenderer.invoke('stack:labels:save', all),
    }),
    /* B18: the user's themes; files are unpacked and validated in main */
    theme: Object.freeze({
      list: () => ipcRenderer.invoke('stack:theme:list'),
      install: (bytes) => ipcRenderer.invoke('stack:theme:install', bytes),
      installPath: (path) => ipcRenderer.invoke('stack:theme:install-path', String(path)),
      save: (p) => ipcRenderer.invoke('stack:theme:save', p),
      remove: (id) => ipcRenderer.invoke('stack:theme:remove', String(id)),
      exportTheme: (p) => ipcRenderer.invoke('stack:theme:export', p),
      importDialog: (label) => ipcRenderer.invoke('stack:theme:import-dialog', String(label || '')),
    }),
    /* B16: pickers for playlist files and the listening-log export */
    playlists: Object.freeze({
      open: () => ipcRenderer.invoke('stack:playlists:open'),
      save: (kind, name) => ipcRenderer.invoke('stack:playlists:save', kind, name),
    }),
    /* B19: layout.json, the user's layouts and profiles */
    layout: Object.freeze({
      load: () => ipcRenderer.invoke('stack:layout:load'),
      save: (all) => ipcRenderer.invoke('stack:layout:save', all),
    }),
    /* B22: the UI scale is the window's own zoom, so canvases and layout stay sharp */
    a11y: Object.freeze({
      zoom: (f) => webFrame.setZoomFactor(Math.max(0.75, Math.min(2, Number(f) || 1))),
    }),
    /* B13: a track's lyrics (embedded, sidecar .lrc, the store) and its saved offset */
    lyrics: Object.freeze({
      find: (track) => ipcRenderer.invoke('stack:lyrics:find', track),
      offset: (p) => ipcRenderer.invoke('stack:lyrics:offset', p),
    }),
    /* B21: the mini player. The main window opens it and pushes state; the mini window
       gets the state and sends back a few command ids (main checks who sends what) */
    mini: Object.freeze({
      open: (o) => ipcRenderer.invoke('stack:mini:open', o),
      close: () => ipcRenderer.send('stack:mini:close'),
      set: (o) => ipcRenderer.send('stack:mini:set', o),
      push: (s) => ipcRenderer.send('stack:mini:push', s),
      showMain: () => ipcRenderer.send('stack:mini:show-main'),
      onCommand: (fn) => {
        const h = (_e, id) => fn(String(id));
        ipcRenderer.on('stack:mini:command', h);
        return () => ipcRenderer.off('stack:mini:command', h);
      },
      onClosed: (fn) => {
        const h = () => fn();
        ipcRenderer.on('stack:mini:closed', h);
        return () => ipcRenderer.off('stack:mini:closed', h);
      },
      onWant: (fn) => {
        const h = () => fn();
        ipcRenderer.on('stack:mini:want', h);
        return () => ipcRenderer.off('stack:mini:want', h);
      },
      onState: (fn) => {
        const h = (_e, s) => fn(s);
        ipcRenderer.on('stack:mini:state', h);
        return () => ipcRenderer.off('stack:mini:state', h);
      },
      onShown: (fn) => {
        const h = (_e, v) => fn(!!v);
        ipcRenderer.on('stack:mini:shown', h);
        return () => ipcRenderer.off('stack:mini:shown', h);
      },
      ready: () => ipcRenderer.send('stack:mini:ready'),
      command: (id) => ipcRenderer.send('stack:mini:command', String(id)),
    }),
    /* B15: lyrics tools (save, .lrc folder import, which songs miss synced lyrics, clipboard) */
    lyricstools: Object.freeze({
      save: (r) => ipcRenderer.invoke('stack:lyricstools:save', r),
      scan: (q) => ipcRenderer.invoke('stack:lyricstools:scan', q),
      read: (file) => ipcRenderer.invoke('stack:lyricstools:read', String(file)),
      synced: (tracks) => ipcRenderer.invoke('stack:lyricstools:synced', tracks),
      copy: (text) => ipcRenderer.invoke('stack:lyricstools:copy', String(text)),
      paste: () => ipcRenderer.invoke('stack:lyricstools:paste'),
    }),
    /* B20: native output (stack-out): calls answer with a promise, events arrive on on() */
    output: Object.freeze({
      config: () => ipcRenderer.sendSync('stack:output:config'),
      call: (method, arg) => ipcRenderer.invoke('stack:output:call', String(method), arg),
      on: (fn) => {
        const h = (_e, ev) => fn(ev);
        ipcRenderer.on('stack:output:event', h);
        return () => ipcRenderer.off('stack:output:event', h);
      },
    }),
    /* B26: the community themes folder (watched) and classic .wsz skins (colours only) */
    looks: Object.freeze({
      community: () => ipcRenderer.invoke('stack:looks:community'),
      wszDialog: (label) => ipcRenderer.invoke('stack:looks:wsz-dialog', String(label || '')),
      wszBytes: (bytes, name) => ipcRenderer.invoke('stack:looks:wsz-bytes', bytes, String(name || '')),
      onFound: (fn) => {
        const h = (_e, v) => fn(v);
        ipcRenderer.on('stack:looks:found', h);
        return () => ipcRenderer.off('stack:looks:found', h);
      },
    }),
    /* B24: licence texts for the About page, and the install folder */
    about: Object.freeze({
      licence: (id) => ipcRenderer.invoke('stack:about:licence', String(id)),
      folder: () => ipcRenderer.invoke('stack:about:folder'),
    }),
  }),
);
ipcRenderer.on('stack:decode:port', (e, msg) => {
  window.postMessage({ stackDecodePort: String(msg.id) }, '*', e.ports);
});
