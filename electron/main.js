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
import { parseArgs } from './args.js';
import { requestOpen } from './open.js';
import { initShell, attachWindow, showWindow, prefs } from './shell.js';

setupPaths();
initLog(logDir());
applyOfflineSwitches(app);
registerScheme();

initShell();

/* what this launch asks to open; a second instance hands it to the first through
   the lock's additionalData (argv alone gets mangled by Chromium on Windows) */
const launchReq = parseArgs(process.argv, {
  cwd: process.cwd(),
  appRoot: app.isPackaged ? undefined : ROOT,
});

/* the lock is per userData folder. Tests run many instances side by side, each with
   its own STACK_USER_DATA, and skip it unless a spec opts in (STACK_SINGLE_INSTANCE=1). */
const useLock = !process.env.STACK_USER_DATA || process.env.STACK_SINGLE_INSTANCE === '1';
const gotLock = useLock ? app.requestSingleInstanceLock(launchReq) : true;
if (!gotLock) app.quit();

process.on('uncaughtException', (e) =>
  log('error', 'main', 'uncaught', { err: String(e?.stack || e) }),
);
process.on('unhandledRejection', (e) =>
  log('error', 'main', 'unhandled rejection', { err: String(e) }),
);

function createWindow() {
  const { st, place } = loadWindowState(windowFile());
  const win = new BrowserWindow({
    width: place.width,
    height: place.height,
    ...(Number.isFinite(place.x) ? { x: place.x, y: place.y } : { center: true }),
    frame: prefs.frame !== 'frameless',
    icon: `${ROOT}/electron/assets/icon.png`,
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
  trackWindowState(win, windowFile(), st);
  attachWindow(win);
  win.once('ready-to-show', () => {
    if (place.maximized) win.maximize();
    win.show();
    if (place.fullscreen) win.setFullScreen(true);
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
  requestOpen(launchReq, 'play');
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('second-instance', (_e, argv, cwd, data) => {
  /** @type {any} */
  const d = data;
  const req =
    d && Array.isArray(d.paths) && typeof d.mode === 'string'
      ? {
          paths: d.paths.map(String),
          mode: ['play', 'enqueue'].includes(d.mode) ? d.mode : 'default',
        }
      : parseArgs(argv, { cwd, appRoot: app.isPackaged ? undefined : ROOT });
  log('info', 'main', 'second instance', { paths: req.paths.length, mode: req.mode });
  showWindow();
  requestOpen(req, prefs.openWhileRunning);
});

app.on('window-all-closed', () => {
  app.quit();
});
