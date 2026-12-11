/* Decode IPC (B09): the renderer asks for a decode with 'stack:decode:open' and gets a
   MessagePort back on 'stack:decode:port'; PCM then flows over that port straight to the
   AudioWorklet, never through ipcMain. The service lives in src/main/decode/. */
import { app, ipcMain, MessageChannelMain } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createDecodeService } from '../../src/main/decode/service.js';
import { findFfmpeg } from '../../src/main/decode/args.js';
import { userData, ROOT } from '../paths.js';
import { log } from '../log.js';
import { ORIGIN } from '../resolve.js';

/** @param {Electron.IpcMainEvent | Electron.IpcMainInvokeEvent} e */
const fromApp = (e) => !!e.senderFrame?.url.startsWith(ORIGIN + '/');

export function registerDecodeIpc() {
  const ff = findFfmpeg({
    env: process.env,
    platform: process.platform,
    arch: process.arch,
    resourcesPath: process.resourcesPath,
    packaged: app.isPackaged,
    root: ROOT,
    exists: existsSync,
  });
  log(ff.from === 'path' ? 'warn' : 'info', 'decode', 'decoder', ff);
  /** @type {ReturnType<typeof createDecodeService> | null} */
  let service = null;
  /* userData is only final after setupPaths(), so the service is made on first use */
  const svc = () =>
    (service ||= createDecodeService({
      bin: ff.bin,
      tmp: join(userData(), 'decode-tmp'),
      log: (lvl, msg, data) => log(lvl, 'decode', msg, data),
    }));

  ipcMain.on('stack:decode:open', (e, id, req) => {
    if (!fromApp(e) || typeof id !== 'string' || !req || typeof req !== 'object') return;
    const { port1, port2 } = new MessageChannelMain();
    svc()
      .open(req, /** @type {any} */ (port1))
      .catch((err) => {
        log('warn', 'decode', 'open failed', { err: String(err?.message || err) });
        port1.postMessage({ type: 'error', message: String(err?.message || err) });
      });
    e.sender.postMessage('stack:decode:port', { id }, [port2]);
  });
  ipcMain.handle('stack:decode:peaks', (e, req, buckets) => {
    if (!fromApp(e)) throw new Error('decode calls are only for the app page');
    return svc().peaks(req, Math.max(16, Math.min(4096, Number(buckets) || 480)));
  });
  ipcMain.on('stack:decode:config', (e) => {
    e.returnValue = { sink: process.env.STACK_AUDIO_SINK || '', decoder: ff.from };
  });
  app.on('will-quit', () => service?.stop());
}
