/* The native output service (main process): one native player, the sidecar for the chosen
   device, and the FFmpeg the decoder already uses. Electron's IPC (electron/ipc/output.js)
   is a thin shell around this. */
import { readFileSync } from 'node:fs';
import { createSidecar, listDevices } from './sidecar.js';
import { createNativePlayer } from './player.js';
import { startFeed, probe } from './feed.js';
import { holderOf } from './holder.js';
import { parseInfo } from '../decode/info.js';
import { readMp4Trim } from '../decode/mp4.js';

/**
 * @param {{bin: string, ffmpeg: string, paced?: boolean, home?: string,
 *   emit: (e: Record<string, any>) => void,
 *   log: (lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, d?: Record<string, unknown>) => void}} o
 */
export function createOutputService(o) {
  let device = 'default';
  const read = (/** @type {string} */ p) => {
    try {
      return readFileSync(p, 'utf8');
    } catch {
      return null;
    }
  };
  /** busy: say who has the card, so the message can name it */
  const emit = (/** @type {Record<string, any>} */ e) => o.emit(e.code === 'busy' ? { ...e, holder: holderOf(device, { read }) } : e);
  const player = createNativePlayer({
    sidecar: (onEvent, onExit) => createSidecar({ bin: o.bin, device, paced: o.paced, home: o.home, onEvent, onExit, log: o.log }),
    probe: (path) => probe(o.ffmpeg, path, parseInfo),
    trim: (path) => readMp4Trim(path),
    feed: (f) => startFeed({ bin: o.ffmpeg, ...f }),
    emit,
    log: o.log,
  });
  /** @param {any} r  an answer that failed for a busy device gets the holder too */
  const named = (r) => (r && r.ok === false && r.code === 'busy' ? { ...r, holder: holderOf(device, { read }) } : r);

  return {
    /** @param {string} method @param {any} arg */
    async call(method, arg) {
      switch (method) {
        case 'open':
          return named(await player.open(arg));
        case 'play':
          return named(await player.play());
        case 'pause':
          return player.pause();
        case 'seek':
          return player.seek(Number(arg) || 0);
        case 'preload':
          return player.preload(arg);
        case 'dropNext':
          return player.dropNext();
        case 'clear':
          return player.clear();
        case 'state':
          return { ...player.state(), device };
        case 'devices':
          return listDevices(o.bin);
        case 'device':
          /* a new device is a new sidecar: the old one lets go of its card first */
          if (String(arg || 'default') !== device) {
            await player.clear();
            player.quit();
            device = String(arg || 'default');
          }
          return device;
        default:
          throw new Error(`unknown output call ${method}`);
      }
    },
    stop: () => player.quit(),
  };
}
