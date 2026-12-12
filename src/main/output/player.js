/* The native player (main process): plays the renderer's voices through stack-out. One
   voice is opened (the device is tried, then released), play() claims the device and feeds
   PCM, the preloaded next voice is fed right after the current one's last byte (gapless
   when the format is the same: the device never closes). Pause and seek release the
   device (X) and restart from the heard position, so another program can use the card
   while we are paused. Positions come from the sidecar's "frames heard" count. */
import { frame, sameFormat } from './frames.js';
import { attempts } from './pcm.js';
import { makeItem, describe } from './item.js';

/** @typedef {import('./frames.js').PcmFormat} PcmFormat */
/** @typedef {import('./pcm.js').Attempt} Attempt */
/** @typedef {import('./pcm.js').NativeMode} NativeMode */
/** @typedef {import('../decode/info.js').SourceInfo} SourceInfo */
/** @typedef {import('./item.js').Item} Item */
/**
 * @typedef {{item: Item, offset: number, at: number, frames: number, done: boolean}} Seg
 *   at: the sidecar's frame count where this segment begins
 */

/**
 * @param {{sidecar: (onEvent: (e: any) => void, onExit: () => void) => import('./sidecar.js').Sidecar,
 *   probe: (path: string) => Promise<SourceInfo | null>,
 *   trim: (path: string) => Promise<{skip: number, frames: number, timescale: number} | null>,
 *   feed: (o: {path: string, start: number, fmt: PcmFormat, own: PcmFormat, limit?: number,
 *     data: (b: Buffer) => Promise<void>, end: (frames: number) => void, error: (m: string) => void}) => {stop: () => void},
 *   emit: (e: Record<string, any>) => void, log: (lvl: any, msg: string, d?: any) => void,
 *   retryMs?: number}} o
 */
export function createNativePlayer(o) {
  /** @type {import('./sidecar.js').Sidecar | null} */
  let sc = null;
  /** @type {Item | null} */ let cur = null;
  /** @type {Item | null} */ let next = null;
  /** @type {Seg[]} */ let segs = [];
  /** @type {{seg: Seg, stop: () => void} | null} */ let feeding = null;
  let playing = false;
  let held = false; /* the device is open (the sidecar holds it) */
  let heardSeg = -1;
  let heard = 0;

  const NOFILE = { ok: false, code: 'file', msg: 'the decoder could not read this file' };
  const side = () => (sc && sc.alive() ? sc : (sc = o.sidecar(onEvent, onExit)));
  const bpf = (/** @type {PcmFormat} */ f) => f.channels * f.container;
  const fmtOf = (/** @type {Item} */ i) => /** @type {Attempt} */ (i.attempt).fmt;

  /** @param {Item} item @returns {Promise<{ok: true, ev: any} | {ok: false, code: string, msg: string}>} */
  async function claim(item) {
    /* the attempt that worked before is tried first; a lossless join keeps the open format */
    const list = item.attempt ? [item.attempt, ...attempts(item.info, item.mode)] : attempts(item.info, item.mode);
    /** @type {{ok: false, code: string, msg: string}} */
    let last = { ok: false, code: 'format', msg: 'no format the device takes' };
    for (const a of list) {
      const r = await side().format(a.fmt);
      if (r.ok) {
        item.attempt = a;
        held = true;
        return r;
      }
      last = r;
      if (r.code !== 'format') break;
    }
    return last;
  }

  /** Stops feeding and releases the device; the segments fed so far are forgotten. */
  async function halt() {
    feeding?.stop();
    feeding = null;
    /* a next voice already being fed is not lost: it is fed again after the current one */
    const fedNext = segs.find((s, i) => i > heardSeg && s.item !== cur && s.offset === 0);
    if (fedNext && !next) next = fedNext.item;
    segs = [];
    heardSeg = -1;
    heard = 0;
    if (held && sc?.alive()) await sc.stop();
    held = false;
  }

  /** Seconds into the voice being heard. */
  function position() {
    const s = segs[heardSeg];
    if (!s) return cur?.start || 0;
    return s.offset + Math.max(0, heard - s.at) / fmtOf(s.item).rate;
  }

  /** @param {Item} item @param {number} offset */
  function feed(item, offset) {
    const fmt = fmtOf(item);
    const last = segs[segs.length - 1];
    /** @type {Seg} */
    const seg = { item, offset, at: last ? last.at + last.frames : 0, frames: 0, done: false };
    segs.push(seg);
    const rate = item.info.rate;
    const limit = item.limit === undefined ? undefined : Math.max(0, Math.round(item.limit - offset * rate));
    const me = { seg, stop: () => {} };
    const f = o.feed({
      path: item.path,
      start: offset + item.skip,
      fmt,
      own: item.own,
      limit,
      data: async (b) => {
        if (feeding !== me) return;
        seg.frames += b.length / bpf(fmt);
        await side().write(frame('D', b));
      },
      end: () => {
        if (feeding !== me) return;
        seg.done = true;
        feeding = null;
        void side().write(frame('E'));
        void chain();
      },
      error: (m) => {
        if (feeding !== me) return;
        o.log('warn', 'native feed failed', { path: item.path, m });
        seg.done = true;
        feeding = null;
        o.emit({ ev: 'error', id: item.id, message: m });
        void chain();
      },
    });
    me.stop = f.stop;
    feeding = me;
  }

  /** The preloaded voice follows the last byte of the current one. */
  async function chain() {
    if (!playing || feeding || !next) return;
    const n = next;
    next = null;
    const prev = segs[segs.length - 1];
    if (!n.attempt || !prev || !sameFormat(fmtOf(n), fmtOf(prev.item))) {
      /* another format: the sidecar plays out the old one, then reopens (a gap here is
         unavoidable with a device held exclusively) */
      const r = await claim(n);
      if (!playing) return;
      if (!r.ok) return void o.emit({ ev: 'fallback', code: r.code, msg: r.msg, id: n.id, at: 0 });
    } else void side().format(fmtOf(n)); /* kept open: no wait, or the card would run dry */
    feed(n, 0);
  }

  /** @param {any} e */
  function onEvent(e) {
    if (e.ev === 'pos') {
      if (!segs.length || sc?.stopsPending()) return; /* a count from before the last X */
      heard = e.frames;
      let i = heardSeg < 0 ? 0 : heardSeg;
      while (i + 1 < segs.length && segs[i].done && heard >= segs[i + 1].at) i++;
      if (i !== heardSeg) {
        const first = heardSeg < 0;
        heardSeg = i;
        cur = segs[i].item;
        if (!first) o.emit({ ev: 'start', id: cur.id });
      }
      o.emit({ ev: 'pos', id: cur?.id, sec: position() });
      const s = segs[segs.length - 1];
      if (playing && s.done && !feeding && !next && heardSeg === segs.length - 1 && heard >= s.at + s.frames) {
        playing = false;
        if (cur) cur.start = 0;
        void halt();
        o.emit({ ev: 'drained' });
      }
    } else if (e.ev === 'error' && e.code === 'device-lost') lost(String(e.msg || 'device lost'));
    else if (e.ev === 'started') o.emit({ ev: 'sound' });
  }

  function onExit() {
    held = false;
    if (playing) lost('stack-out stopped');
  }

  /** Unplugged, asleep, or the sidecar died: one more try from the same place, else Shared. */
  function lost(/** @type {string} */ msg) {
    if (!playing || !cur) return;
    const at = position();
    const item = cur;
    o.log('warn', 'native output lost', { msg, at });
    o.emit({ ev: 'recovering', msg });
    playing = false;
    void halt().then(() =>
      setTimeout(async () => {
        if (cur !== item || playing) return;
        item.start = at;
        const r = await api.play();
        if (r && !r.ok) o.emit({ ev: 'fallback', code: 'device-lost', msg, id: item.id, at });
      }, o.retryMs ?? 700),
    );
  }

  const api = {
    /**
     * A voice started by hand (or a mode switch): checks the device takes it, then lets go.
     * @param {{id: string, path: string, start?: number, mode: NativeMode}} r
     */
    async open(r) {
      playing = false;
      await halt();
      next = null;
      cur = null;
      const item = await makeItem(o, r);
      if (!item) return NOFILE;
      const c = await claim(item);
      await halt();
      if (!c.ok) return { ok: false, code: c.code, msg: c.msg };
      cur = item;
      return { ok: true, info: item.info, ...describe(item, c.ev) };
    },
    async play() {
      if (!cur || playing) return { ok: true };
      playing = true;
      const r = await claim(cur);
      if (!playing) return { ok: true };
      if (!r.ok) {
        playing = false;
        held = false;
        return { ok: false, code: r.code, msg: r.msg };
      }
      segs = [];
      heardSeg = -1;
      feed(cur, cur.start);
      return { ok: true, ...describe(cur, r.ev) };
    },
    async pause() {
      if (!playing || !cur) return { sec: position() };
      const at = position();
      playing = false;
      const item = cur;
      await halt();
      item.start = at;
      cur = item;
      return { sec: at };
    },
    /** @param {number} to */
    async seek(to) {
      if (!cur) return;
      const was = playing;
      const item = cur;
      playing = false;
      await halt();
      cur = item;
      item.start = Math.max(0, to);
      if (was) await api.play();
    },
    /** @param {{id: string, path: string, mode: NativeMode}} r */
    async preload(r) {
      const item = await makeItem(o, r);
      if (!item) return NOFILE;
      const info = item.info;
      /* the same format as what plays now joins without reopening the device */
      const now = segs[segs.length - 1]?.item || cur;
      const fit = now?.attempt && attempts(info, r.mode).find((a) => sameFormat(a.fmt, fmtOf(now)) && !a.convert.length);
      if (fit) item.attempt = fit;
      next = item;
      void chain();
      return { ok: true, info, ...describe(item, null) };
    },
    /** The queue changed: forget the next voice; if it is already being fed, refeed the current. */
    async dropNext() {
      next = null;
      const fed = segs.some((s, i) => i > Math.max(0, heardSeg) && s.item !== cur);
      if (fed && cur) {
        await api.seek(position());
        next = null;
      }
    },
    async clear() {
      playing = false;
      await halt();
      cur = next = null;
    },
    quit() {
      playing = false;
      feeding?.stop();
      sc?.quit();
      sc = null;
    },
    /** For the signal path: what the device was asked for and what it took. */
    state: () => ({ playing, held, cur: cur && describe(cur, null) }),
  };

  return api;
}
