/* Desktop-player behaviour around the one window: close-to-tray, saving the session
   before the window goes away, tray and media keys following the settings. */
import { app, ipcMain } from 'electron';
import { readShellPrefs, cleanPrefs } from '../src/main/app/prefs.js';
import { settingsFile } from './paths.js';
import { setTray } from './tray.js';
import { setThumbar } from './thumbar.js';
import { setGlobalMediaKeys, mediaKeySwitches } from './media-keys.js';
import { log } from './log.js';

/** @typedef {import('../src/main/app/prefs.js').ShellPrefs} ShellPrefs */

/** @type {ShellPrefs} */
export let prefs = cleanPrefs({});
/** @type {Electron.BrowserWindow | null} */
let win = null;
let quitting = false;
let flushed = false;
let playing = false;
/** @type {import('./tray.js').TrayLabels} */
let labels = { show: 'The Stack', toggle: '⏯', next: '⏭', prev: '⏮', quit: '✕', tip: 'The Stack' };

/** Before 'ready': settings the window and Chromium switches depend on. */
export function initShell() {
  prefs = readShellPrefs(settingsFile());
  mediaKeySwitches(app, prefs.mediaKeys);
  app.on('before-quit', () => {
    quitting = true;
  });
}

export function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** Media keys, tray items: run the renderer's transport command. @param {string} action */
const sendAction = (action) => {
  if (win && !win.isDestroyed()) win.webContents.send('stack:shell:action', action);
};

function applyPrefs() {
  setTray(prefs.closeToTray, labels, {
    show: showWindow,
    command: sendAction,
    quit: () => app.quit(),
  });
  setGlobalMediaKeys(prefs.mediaKeys === 'global', sendAction);
  setThumbar(win, { playing, labels, send: sendAction });
}

/** Asks the renderer to save the session; gives up after 1.5 s so quit never hangs. */
function flushRenderer() {
  return new Promise((done) => {
    if (!win || win.isDestroyed()) return done(undefined);
    const t = setTimeout(() => {
      log('warn', 'main', 'session flush timed out');
      done(undefined);
    }, 1500);
    ipcMain.once('stack:shell:flushed', () => {
      clearTimeout(t);
      done(undefined);
    });
    win.webContents.send('stack:shell:flush');
  });
}

/** @param {Electron.BrowserWindow} w */
export function attachWindow(w) {
  win = w;
  w.on('close', (e) => {
    if (prefs.closeToTray && !quitting) {
      e.preventDefault();
      w.hide();
      return;
    }
    if (flushed) return;
    e.preventDefault();
    void flushRenderer().then(() => {
      flushed = true;
      if (!w.isDestroyed()) w.close();
    });
  });
  w.on('closed', () => {
    win = null;
  });
  /* the taskbar only takes thumbnail buttons once the window is on screen */
  w.on('show', () => setThumbar(w, { playing, labels, send: sendAction }));
  applyPrefs();
}

export function registerShellIpc() {
  ipcMain.on('stack:shell:prefs', (_e, p, l) => {
    const next = cleanPrefs(p);
    if (l && typeof l === 'object')
      labels = /** @type {typeof labels} */ (
        Object.fromEntries(
          Object.entries(labels).map(([k, v]) => [k, String(l[k] ?? v).slice(0, 80)]),
        )
      );
    /* frame and media-key mode apply at the next start: the window frame and the
       Chromium media-key switch cannot change on a live window */
    prefs = { ...next, frame: prefs.frame, mediaKeys: prefs.mediaKeys };
    applyPrefs();
  });
  ipcMain.on('stack:shell:playing', (_e, on) => {
    if (playing === !!on) return;
    playing = !!on;
    setThumbar(win, { playing, labels, send: sendAction });
  });
  ipcMain.on('stack:shell:window', (_e, what) => {
    if (!win || win.isDestroyed()) return;
    if (what === 'minimize') win.minimize();
    else if (what === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
    else if (what === 'close') win.close();
  });
}
