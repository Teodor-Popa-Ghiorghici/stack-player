/* Main-process side of the library: starts the utility process on first use, forwards
   calls, makes cover thumbnails (nativeImage lives here, not in utility processes) and
   records event-loop delay while a scan runs, so the "UI stays responsive" budget is
   measured, not assumed. */
import { utilityProcess, nativeImage } from 'electron';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {(event: string, data: any) => void} Listener */

/**
 * @param {{dir: string, ffmpeg?: string, log: (lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void}} o
 */
export function createLibraryHost(o) {
  /** @type {Electron.UtilityProcess | null} */
  let child = null;
  /** @type {Promise<void> | null} */
  let ready = null;
  let seq = 0;
  /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
  const calls = new Map();
  /** @type {Set<Listener>} */
  const listeners = new Set();
  /** @type {ReturnType<typeof monitorEventLoopDelay> | null} */
  let lag = null;
  let scanStart = 0;

  function start() {
    if (ready) return ready;
    const entry = fileURLToPath(new URL('./utility.js', import.meta.url));
    const c = utilityProcess.fork(entry, [], { serviceName: 'The Stack library', stdio: 'inherit' });
    child = c;
    ready = new Promise((resolve, reject) => {
      c.once('exit', () => reject(new Error('library process exited before it was ready')));
      c.on('message', (m) => {
        if (m.type === 'ready') resolve();
        else if (m.type === 'reply') {
          const p = calls.get(m.id);
          calls.delete(m.id);
          if (m.error) p?.reject(new Error(m.error));
          else p?.resolve(m.result);
        } else if (m.type === 'log') o.log(m.lvl, m.msg, m.data);
        else if (m.type === 'event') onEvent(m.event, m.data);
      });
    });
    c.on('exit', (code) => {
      o.log(code ? 'error' : 'info', 'library process exited', { code });
      for (const p of calls.values()) p.reject(new Error('library process exited'));
      calls.clear();
      child = null;
      ready = null;
    });
    c.postMessage({ type: 'init', dir: o.dir, ffmpeg: o.ffmpeg });
    return ready;
  }

  /** @param {string} event @param {any} data */
  function onEvent(event, data) {
    if (event === 'scan' && lag) {
      if (data.phase === 'finish') {
        lag.disable();
        const ms = (/** @type {number} */ n) => Math.round((n / 1e6) * 10) / 10;
        o.log('info', 'scan main-thread lag', { maxMs: ms(lag.max), p99Ms: ms(lag.percentile(99)), scanMs: Date.now() - scanStart, files: data.total });
        lag = null;
      }
    }
    for (const l of listeners) l(event, data);
  }

  /** @param {string} method @param {any[]} args */
  async function call(method, args) {
    if (method === 'scan' && !lag) {
      lag = monitorEventLoopDelay({ resolution: 10 });
      lag.enable();
      scanStart = Date.now();
    }
    try {
      await start();
      const id = ++seq;
      return await new Promise((resolve, reject) => {
        calls.set(id, { resolve, reject });
        child?.postMessage({ id, method, args });
      });
    } finally {
      /* a scan with nothing to do sends no 'finish' */
      if (method === 'scan' && lag) {
        lag.disable();
        lag = null;
      }
    }
  }

  const thumbDir = join(o.dir, 'covers', 'thumbs');
  /** Thumbnail bytes (JPEG), cached on disk by cover hash and size. */
  /** @param {string} id @param {number} size */
  async function cover(id, size) {
    if (!/^[0-9a-f]{40}$/.test(id)) return null;
    const px = size <= 128 ? 128 : 512;
    const file = join(thumbDir, `${id}-${px}.jpg`);
    try {
      await access(file);
      return new Uint8Array(await readFile(file));
    } catch {
      /* not cached yet */
    }
    const src = /** @type {{file: string} | null} */ (await call('coverFile', [id]));
    if (!src?.file) return null;
    const img = nativeImage.createFromBuffer(await readFile(src.file));
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize();
    const scaled = width > px || height > px ? img.resize(width >= height ? { width: px, quality: 'good' } : { height: px, quality: 'good' }) : img;
    const jpg = scaled.toJPEG(85);
    await mkdir(thumbDir, { recursive: true });
    await writeFile(file, jpg);
    return new Uint8Array(jpg);
  }

  return {
    call,
    cover,
    /** @param {Listener} fn */
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    stop() {
      child?.postMessage({ type: 'close' });
    },
  };
}
