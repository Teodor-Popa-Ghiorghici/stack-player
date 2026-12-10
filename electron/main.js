/* The Stack - Electron main process. Hosts src/renderer/ from stack://app/ in a
   sandboxed window; everything else is behind narrow IPC (electron/ipc/). */
import { app, BrowserWindow, Menu } from 'electron';
import { setupPaths, ROOT, logDir, windowFile } from './paths.js';
import { initLog, log, consoleLevel } from './log.js';
import { registerScheme, handleScheme } from './protocol.js';
import { applyOfflineSwitches, lockDownSession } from './offline.js';
import { loadWindowState, trackWindowState, MIN_W, MIN_H } from './window-state.js';
import { ORIGIN, ENTRY } from './resolve.js';
import { registerIpc } from './ipc/index.js';

setupPaths();
initLog(logDir());
applyOfflineSwitches(app);
registerScheme();

/* tests run many instances side by side, each with its own STACK_USER_DATA */
const gotLock = process.env.STACK_USER_DATA ? true : app.requestSingleInstanceLock();
if (!gotLock) app.quit();

process.on('uncaughtException', (e) =>
  log('error', 'main', 'uncaught', { err: String(e?.stack || e) }),
);
process.on('unhandledRejection', (e) =>
  log('error', 'main', 'unhandled rejection', { err: String(e) }),
);

function createWindow() {
  const st = loadWindowState(windowFile());
  const win = new BrowserWindow({
    width: st.width || 1280,
    height: st.height || 800,
    x: st.x,
    y: st.y,
    minWidth: MIN_W,
    minHeight: MIN_H,
    backgroundColor: '#101010',
    show: false,
    autoHideMenuBar: true,
    title: 'The Stack',
    webPreferences: {
      preload: `${ROOT}/electron/preload.cjs`,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      /* playback and the clock must not stall when the window is hidden */
      backgroundThrottling: false,
      spellcheck: false,
      devTools: !app.isPackaged || process.env.STACK_TEST === '1',
    },
  });
  trackWindowState(win, windowFile());
  win.once('ready-to-show', () => {
    win.show();
    if (st.fullscreen) win.setFullScreen(true);
  });

  const wc = win.webContents;
  wc.on('console-message', (e) => {
    const { level, message, sourceId, lineNumber } = /** @type {any} */ (e);
    log(consoleLevel(level), 'renderer', message, { at: `${sourceId}:${lineNumber}` });
  });
  wc.on('render-process-gone', (_e, d) =>
    log('error', 'main', 'renderer gone', { reason: d.reason }),
  );
  wc.on('preload-error', (_e, path, err) => log('error', 'preload', String(err), { path }));
  wc.on('before-input-event', (ev, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      ev.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
    if (!app.isPackaged && input.key === 'F12') wc.toggleDevTools();
  });
  /* never leave the app origin; never open new windows */
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (ev, url) => {
    if (!url.startsWith(ORIGIN + '/')) ev.preventDefault();
  });

  win.loadURL(ENTRY);
  return win;
}

app.whenReady().then(() => {
  if (!gotLock) return;
  log('info', 'main', 'start', { version: app.getVersion(), electron: process.versions.electron });
  lockDownSession();
  Menu.setApplicationMenu(null);
  registerIpc();
  handleScheme(ROOT);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('second-instance', () => {
  const [w] = BrowserWindow.getAllWindows();
  if (w) {
    if (w.isMinimized()) w.restore();
    w.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
