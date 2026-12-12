/* Native output IPC (B20): the renderer's native voices call 'stack:output:call' and hear
   back on 'stack:output:event' (positions, track starts, device lost, fallback). The
   service and the native player live in src/main/output/. */
import { app, ipcMain } from 'electron';
import { existsSync } from 'node:fs';
import { createOutputService } from '../../src/main/output/service.js';
import { findStackOut } from '../../src/main/output/pcm.js';
import { findFfmpeg } from '../../src/main/decode/args.js';
import { ROOT } from '../paths.js';
import { log } from '../log.js';
import { ORIGIN } from '../resolve.js';

/** @param {Electron.IpcMainEvent | Electron.IpcMainInvokeEvent} e */
const fromApp = (e) => !!e.senderFrame?.url.startsWith(ORIGIN + '/');
const CALLS = new Set(['open', 'play', 'pause', 'seek', 'preload', 'dropNext', 'clear', 'state', 'devices', 'device']);

export function registerOutputIpc() {
  const where = { env: process.env, platform: process.platform, resourcesPath: process.resourcesPath, packaged: app.isPackaged, root: ROOT, exists: existsSync };
  const so = findStackOut(where);
  const ff = findFfmpeg({ ...where, arch: process.arch });
  log(so ? 'info' : 'warn', 'output', 'stack-out', so || { missing: true });
  /** @type {Electron.WebContents | null} the page whose voices are playing */
  let page = null;
  /** @type {ReturnType<typeof createOutputService> | null} */
  let service = null;
  const svc = () =>
    (service ||= createOutputService({
      bin: /** @type {{bin: string}} */ (so).bin,
      ffmpeg: ff.bin,
      /* tests: a clock for the ALSA tap, and a HOME whose .asoundrc defines it */
      paced: process.env.STACK_OUT_PACED === '1',
      home: process.env.STACK_OUT_HOME || undefined,
      emit: (ev) => {
        if (page && !page.isDestroyed()) page.send('stack:output:event', ev);
      },
      log: (lvl, msg, data) => log(lvl, 'output', msg, data),
    }));

  ipcMain.on('stack:output:config', (e) => {
    e.returnValue = { available: !!so, from: so?.from || null, platform: process.platform };
  });
  ipcMain.handle('stack:output:call', async (e, method, arg) => {
    if (!fromApp(e)) throw new Error('output calls are only for the app page');
    if (!so) return { ok: false, code: 'missing', msg: 'stack-out is not installed' };
    if (!CALLS.has(method)) throw new Error(`unknown output call ${method}`);
    page = e.sender;
    return svc().call(method, arg);
  });
  app.on('will-quit', () => service?.stop());
}
