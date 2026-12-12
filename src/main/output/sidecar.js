/* One stack-out process for one device: frames in, events out. Every F frame gets exactly
   one answer (open, or an error with code busy / format / open), so format() can wait for
   its own. Everything else (pos, track-end, released, device-lost) goes to onEvent. */
import { spawn } from 'node:child_process';
import { frame, formatFrame, lineReader } from './frames.js';
import { sidecarArgs } from './pcm.js';

/** @typedef {import('./frames.js').PcmFormat} PcmFormat */
/** @typedef {{ok: true, ev: Record<string, any>} | {ok: false, code: string, msg: string}} Answer */
/**
 * @typedef {object} Sidecar
 * @property {(fmt: PcmFormat) => Promise<Answer>} format   open the device (or keep it, same format)
 * @property {(b: Buffer) => Promise<void>} write   a frame; resolves when the pipe takes more
 * @property {() => Promise<void>} stop   X: drop everything, release the device at once
 * @property {() => void} quit
 * @property {() => boolean} alive
 * @property {() => number} stopsPending   X frames sent that the sidecar has not answered yet
 */

const ANSWERS = new Set(['busy', 'format', 'open']);

/**
 * @param {{bin: string, device: string, paced?: boolean, home?: string,
 *   onEvent: (e: Record<string, any>) => void, onExit: (code: number | null) => void,
 *   log: (lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void}} o
 *   home: HOME for the sidecar only (tests point ALSA at an .asoundrc with a capture tap)
 * @returns {Sidecar}
 */
export function createSidecar(o) {
  const env = o.home ? { ...process.env, HOME: o.home } : process.env;
  const p = spawn(o.bin, sidecarArgs({ device: o.device, paced: !!o.paced }), { stdio: ['pipe', 'pipe', 'pipe'], env, windowsHide: true });
  let alive = true;
  /** @type {((a: Answer) => void)[]} */
  const waiting = [];
  /** @type {(() => void)[]} */
  const stops = [];
  const fail = (/** @type {string} */ code, /** @type {string} */ msg) => {
    for (const w of waiting.splice(0)) w({ ok: false, code, msg });
    for (const s of stops.splice(0)) s();
  };
  p.stdout.on(
    'data',
    lineReader((e) => {
      if (e.ev === 'open') return void waiting.shift()?.({ ok: true, ev: e });
      if (e.ev === 'error' && ANSWERS.has(e.code)) return void waiting.shift()?.({ ok: false, code: e.code, msg: String(e.msg || '') });
      if (e.ev === 'released') stops.shift()?.();
      if (e.ev === 'noise') return o.log('debug', 'stack-out', { text: e.text });
      o.onEvent(e);
    }),
  );
  /* ALSA prints its own complaints on stderr; they help with a device that will not open */
  p.stderr.on('data', (d) => o.log('debug', 'stack-out stderr', { text: String(d).slice(0, 400) }));
  p.stdin.on('error', () => {}); /* EPIPE after a crash: 'exit' reports it */
  p.on('error', (err) => {
    alive = false;
    fail('open', String(err.message));
    o.onExit(null);
  });
  p.on('exit', (code) => {
    if (!alive) return;
    alive = false;
    fail('exit', `stack-out exited (${code})`);
    o.onExit(code);
  });

  /** @param {Buffer} b */
  const write = (b) =>
    new Promise((/** @type {(v?: any) => void} */ res) => {
      if (!alive) return res();
      if (p.stdin.write(b)) res();
      else p.stdin.once('drain', res);
    });

  return {
    format(fmt) {
      if (!alive) return Promise.resolve({ ok: false, code: 'exit', msg: 'stack-out is not running' });
      return new Promise((res) => {
        waiting.push(res);
        void write(formatFrame(fmt));
      });
    },
    write,
    stop() {
      if (!alive) return Promise.resolve();
      return new Promise((res) => {
        stops.push(res);
        void write(frame('X'));
      });
    },
    quit() {
      if (!alive) return;
      alive = false;
      fail('exit', 'closed');
      p.stdin.end(frame('X'));
      setTimeout(() => p.kill(), 500).unref?.();
    },
    alive: () => alive,
    stopsPending: () => stops.length,
  };
}

/**
 * The devices stack-out can open (`--list`).
 * @param {string} bin @returns {Promise<{id: string, label: string, kind: 'shared' | 'exclusive'}[]>}
 */
export function listDevices(bin) {
  return new Promise((resolve) => {
    /** @type {{id: string, label: string, kind: any}[]} */
    const out = [];
    const p = spawn(bin, ['--list'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    p.stdout.on('data', lineReader((e) => e.ev === 'device' && out.push({ id: String(e.id), label: String(e.desc || e.id), kind: e.kind === 'exclusive' ? 'exclusive' : 'shared' })));
    p.on('error', () => resolve([]));
    p.on('close', () => resolve(out));
  });
}
