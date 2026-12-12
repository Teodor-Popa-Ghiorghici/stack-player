/* The mini player's window (B21): small, frameless, optionally always on top, in sizes
   S, M and L. It plays nothing: the main window sends it what is playing
   (stack:mini:push) and runs what it asks for (stack:mini:command). Only the window that
   opened it may drive it, and only the mini window may send commands. */
import { app, BrowserWindow, ipcMain, screen } from 'electron';
import { ROOT } from './paths.js';
import { ORIGIN } from './resolve.js';
import { log } from './log.js';
import { MINI_SIZES, sizeOf } from '../src/shared/nowplaying/mini.js';

export const MINI_URL = `${ORIGIN}/src/renderer/mini/mini.html`;
/** @type {BrowserWindow | null} */
let mini = null;
/** @type {Electron.WebContents | null} */
let owner = null;
const MAX_STATE = 3_000_000;

/** @param {Electron.WebContents} from @param {{size?: string, onTop?: boolean}} o */
function open(from, o) {
  owner = from;
  const sz = MINI_SIZES[sizeOf(String(o?.size))];
  if (mini && !mini.isDestroyed()) {
    set(o);
    mini.showInactive();
    return true;
  }
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  mini = new BrowserWindow({
    width: sz.w, height: sz.h, x: area.x + area.width - sz.w - 24, y: area.y + area.height - sz.h - 24,
    frame: false, resizable: false, maximizable: false, fullscreenable: false, minimizable: true,
    alwaysOnTop: o?.onTop !== false, backgroundColor: '#101010', show: false, title: 'The Stack',
    icon: `${ROOT}/electron/assets/icon.png`,
    webPreferences: {
      preload: `${ROOT}/electron/preload.cjs`, contextIsolation: true, nodeIntegration: false, sandbox: true,
      webSecurity: true, backgroundThrottling: true, spellcheck: false, devTools: process.env.STACK_TEST === '1',
    },
  });
  /* 'floating' keeps it over normal windows without fighting full-screen ones */
  if (o?.onTop !== false) mini.setAlwaysOnTop(true, 'floating');
  const wc = mini.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (ev, url) => { if (url !== MINI_URL) ev.preventDefault(); });
  wc.on('console-message', (e) => {
    const { message } = /** @type {any} */ (e);
    log('info', 'mini', String(message));
  });
  mini.once('ready-to-show', () => mini?.showInactive());
  mini.on('closed', () => {
    mini = null;
    if (owner && !owner.isDestroyed()) owner.send('stack:mini:closed');
  });
  from.once('destroyed', () => mini?.close());
  void mini.loadURL(MINI_URL);
  log('info', 'main', 'mini open', { size: o?.size, onTop: o?.onTop !== false });
  return true;
}

/** @param {{size?: string, onTop?: boolean}} o */
function set(o) {
  if (!mini || mini.isDestroyed()) return;
  const sz = MINI_SIZES[sizeOf(String(o?.size))];
  const [x, y] = mini.getPosition(), [w, h] = mini.getSize();
  /* grow and shrink around the bottom right corner, where it was put */
  const want = { x: x + w - sz.w, y: y + h - sz.h, width: sz.w, height: sz.h };
  mini.setBounds(want);
  mini.setAlwaysOnTop(o?.onTop !== false, 'floating');
  /* B23: on X11 a fixed-size frameless window sometimes drops a resize that arrives while
     the previous one is still being applied (seen as a flaky size check on loaded CI):
     look again shortly after and ask once more if it did not take */
  const w0 = mini;
  setTimeout(() => {
    if (w0.isDestroyed()) return;
    const [cw, ch] = w0.getSize();
    if (cw !== want.width || ch !== want.height) w0.setBounds(want);
  }, 250).unref?.();
}

const isMini = (/** @type {Electron.IpcMainEvent | Electron.IpcMainInvokeEvent} */ e) => !!mini && !mini.isDestroyed() && e.sender === mini.webContents;
const isOwner = (/** @type {Electron.IpcMainEvent | Electron.IpcMainInvokeEvent} */ e) => !isMini(e) && (!owner || owner.isDestroyed() || e.sender === owner);

/* Every window hears when it is hidden or shown: with background throttling off, Chromium
   keeps a hidden window "visible", and visuals must stop there (src/renderer/visuals/shown.js) */
function watchShown(/** @type {BrowserWindow} */ w) {
  const tell = (/** @type {boolean} */ v) => { if (!w.isDestroyed()) w.webContents.send('stack:mini:shown', v); };
  w.on('hide', () => tell(false));
  w.on('minimize', () => tell(false));
  w.on('show', () => tell(true));
  w.on('restore', () => tell(!!w.isVisible()));
}

export function registerMiniIpc() {
  app.on('browser-window-created', (_e, w) => watchShown(w));
  ipcMain.handle('stack:mini:open', (e, o) => (isMini(e) ? false : open(e.sender, o)));
  ipcMain.on('stack:mini:close', (e) => { if (isOwner(e) || isMini(e)) mini?.close(); });
  ipcMain.on('stack:mini:set', (e, o) => { if (isOwner(e)) set(o); });
  ipcMain.on('stack:mini:push', (e, s) => {
    if (!isOwner(e) || !mini || mini.isDestroyed() || !s || typeof s !== 'object') return;
    if (JSON.stringify(s).length > MAX_STATE) return;
    mini.webContents.send('stack:mini:state', s);
  });
  ipcMain.on('stack:mini:ready', (e) => { if (isMini(e) && owner && !owner.isDestroyed()) owner.send('stack:mini:want'); });
  ipcMain.on('stack:mini:command', (e, id) => {
    if (!isMini(e) || !owner || owner.isDestroyed()) return;
    owner.send('stack:mini:command', String(id).slice(0, 64));
  });
  ipcMain.on('stack:mini:show-main', (e) => {
    if (!owner || owner.isDestroyed()) return;
    void e;
    const w = BrowserWindow.fromWebContents(owner);
    if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
  });
}
