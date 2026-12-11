/* The decode service (main process): opens a session per request and talks to the
   renderer's AudioWorklet over a MessagePort. Files brought in as bytes (drag and drop,
   the file picker) are written once to a temp folder so FFmpeg can seek in them. */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, extname } from 'node:path';
import { startSession } from './session.js';
import { readMp4Trim } from './mp4.js';
import { peaksArgs } from './args.js';

/**
 * @typedef {{path?: string, bytes?: Uint8Array | ArrayBuffer, key?: string, name?: string, start?: number, rate?: number, credit?: number}} DecodeRequest
 * @typedef {{postMessage: (m: any) => void, on: (ev: 'message', fn: (e: {data: any}) => void) => void, start: () => void, close: () => void}} Port
 * @typedef {(lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void} Log
 */

/** @param {{bin: string, tmp: string, log: Log}} o */
export function createDecodeService({ bin, tmp, log }) {
  /** @type {Set<{close: () => void}>} */
  const live = new Set();

  /** @param {DecodeRequest} req @returns {string | null} */
  function pathOf(req) {
    if (req.key) {
      /* bytes come once; later opens (a seek, a replay) name the key only */
      const safe = String(req.key).replace(/[^\w.-]/g, '_');
      const p = join(tmp, safe + (extname(String(req.name || '')) || '.bin'));
      if (req.bytes && !existsSync(p)) {
        mkdirSync(tmp, { recursive: true });
        writeFileSync(p, req.bytes instanceof ArrayBuffer ? new Uint8Array(req.bytes) : req.bytes);
      }
      return p;
    }
    return typeof req.path === 'string' && req.path ? req.path : null;
  }

  /** @param {DecodeRequest} req @param {Port} port */
  async function open(req, port) {
    const path = pathOf(req);
    if (!path || !existsSync(path)) {
      /* the fake library's tracks, a moved file: the engine plays silence for the tagged length */
      port.postMessage({ type: 'format', absent: true });
      port.close();
      return;
    }
    const trim = await readMp4Trim(path).catch(() => null);
    /* the renderer reads the format, then hands the port to its worklet: anything else
       waits for the worklet's first credit so nothing lands in between */
    let granted = false;
    /** @type {any[]} */
    const later = [];
    let formatted = false;
    const send = (/** @type {any} */ m) => (granted || !formatted ? port.postMessage(m) : later.push(m));
    const s = startSession(
      { bin, path, start: Number(req.start) || 0, rate: Number(req.rate) || 0, trim },
      {
        format: (f) => {
          formatted = true;
          port.postMessage({ type: 'format', ...f });
        },
        pcm: (data) => send({ type: 'pcm', data }),
        end: (frames) => {
          send({ type: 'end', frames });
          cleanup();
        },
        error: (message) => {
          log('warn', 'decode failed', { path, message });
          send({ type: 'error', message });
          cleanup();
        },
      },
    );
    /* a first credit with the request: PCM flows as soon as FFmpeg starts (saves a round trip) */
    if (Number(req.credit) > 0) {
      granted = true;
      s.credit(Number(req.credit));
    }
    const entry = { close: () => s.close() };
    live.add(entry);
    const cleanup = () => {
      live.delete(entry);
      /* the port stays open briefly so the last message is delivered */
      setTimeout(() => port.close(), 2000).unref?.();
    };
    port.on('message', (e) => {
      const m = e.data || {};
      if (m.type === 'credit') {
        if (!granted) {
          granted = true;
          for (const x of later.splice(0)) port.postMessage(x);
        }
        s.credit(Number(m.frames));
      }
      else if (m.type === 'close') {
        s.close();
        live.delete(entry);
        port.close();
      }
    });
    /* the renderer went away (output rebuilt, reload) without saying close */
    /** @type {any} */ (port).on('close', () => {
      s.close();
      live.delete(entry);
    });
    port.start();
  }

  /**
   * Min/max pairs for the waveform scrubber (the face draws `buckets` of them).
   * @param {DecodeRequest} req @param {number} buckets @returns {Promise<number[] | null>}
   */
  function peaks(req, buckets) {
    const path = pathOf(req);
    if (!path || !existsSync(path)) return Promise.resolve(null);
    return new Promise((resolve) => {
      const p = spawn(bin, peaksArgs(path), { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      /** @type {Buffer[]} */
      const parts = [];
      p.stdout.on('data', (d) => parts.push(d));
      p.on('error', () => resolve(null));
      p.on('close', () => {
        const b = Buffer.concat(parts);
        const n = Math.floor(b.length / 4);
        if (!n) return resolve(null);
        const s = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 4));
        const out = new Array(buckets * 2).fill(0);
        const per = Math.max(1, n / buckets);
        for (let k = 0; k < buckets; k++) {
          let lo = 0, hi = 0; // prettier-ignore
          for (let i = Math.floor(k * per), e = Math.min(n, Math.floor((k + 1) * per)); i < e; i++) {
            if (s[i] < lo) lo = s[i];
            if (s[i] > hi) hi = s[i];
          }
          out[k * 2] = lo;
          out[k * 2 + 1] = hi;
        }
        resolve(out);
      });
    });
  }

  return {
    open,
    peaks,
    stop() {
      for (const s of live) s.close();
      live.clear();
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}
