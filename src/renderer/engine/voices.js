/* The main thread's view of the worklet's voices: which decode is which track, which one
   is heard, and the clock read from the worklet's reports (frames played at a context
   frame) plus the audio clock since. */

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../main/decode/info.js').SourceInfo} SourceInfo */
/**
 * @typedef {{track: Track, index: number, offset: number, info: SourceInfo | null, absent: boolean,
 *   decodeRate: number, announce: boolean}} Meta
 */

/**
 * @param {{client: ReturnType<typeof import('./decode-client.js').createDecodeClient>,
 *   source: (t: Track) => Promise<any>, output: () => import('./output.js').Output | null,
 *   playing: () => boolean, log: (lvl: any, msg: string, data?: any) => void,
 *   onStart: (t: Track, index: number) => void, onDrained: () => void, onError: (t: Track, m: string) => void,
 *   onSound?: (ago: number) => void, gain?: (t: Track, index: number) => number}} o
 *   gain: B12's linear gain for a track at a queue index (-1: the one started by hand)
 */
export function createVoices(o) {
  /** @type {Map<string, Meta>} */
  const meta = new Map();
  let ids = 0;
  /** @type {string | null} */
  let curId = null;
  /** @type {string | null} */
  let nextId = null;
  let preloadSeq = 0;
  let seekSeq = 0;
  /** @type {Promise<any>} */
  let opening = Promise.resolve();
  let base = { id: '', played: 0, at: 0 };
  /** @type {number | null} the clock while paused, seeking or stopped */
  let frozen = 0;
  let speed = 1;

  const ctx = () => o.output()?.ctx;
  const rateNow = () => ctx()?.sampleRate || 48000;

  function clock() {
    if (frozen !== null) return frozen;
    const m = meta.get(base.id);
    const c = ctx();
    if (!m || !c) return 0;
    const sr = c.sampleRate;
    const since = Math.max(0, Math.min(0.25, c.currentTime - base.at / sr)) * speed;
    return Math.min(m.offset + base.played / sr + since, duration(m.track) || Infinity);
  }

  /** @param {Track | null} t */
  function duration(t) {
    const m = curId ? meta.get(curId) : null;
    if (m && t && m.track === t && m.info?.duration) return m.info.duration;
    return t?.duration || 0;
  }

  /**
   * Opens a decode and hands it to the worklet.
   * @param {Track} track @param {number} start seconds
   * @param {{rate: number | ((fileRate: number) => Promise<number>), front: boolean, keepNext?: boolean,
   *   index?: number, announce?: boolean, xfadeIn?: boolean, smart?: boolean, stale?: () => boolean}} how
   */
  async function attach(track, start, how) {
    const src = await o.source(track).catch(() => null);
    const fixed = typeof how.rate === 'number' ? how.rate : 0;
    /* a quarter second granted up front; the worklet's window covers the rest */
    const req = { ...(src || { path: '' }), start, credit: 12000 };
    let r = await o.client.open({ ...req, rate: fixed });
    if (r.error) return { error: r.error };
    const rate = typeof how.rate === 'function' ? await how.rate(r.absent ? 0 : r.rate) : fixed || rateNow();
    if (!r.absent && r.rate !== rate) {
      /* the output would not take the file's rate (below 44.1 kHz): decode again, resampled */
      r.port?.close();
      r = await o.client.open({ ...req, rate });
      if (r.error) return { error: r.error };
    }
    const out = o.output();
    /* a newer seek or preload overtook this one: it never reaches the worklet */
    if (!out || how.stale?.()) {
      r.port?.close();
      return { error: out ? '' : 'no audio output' };
    }
    const id = `v${++ids}`;
    meta.set(id, {
      track,
      index: how.index ?? -1,
      offset: start,
      info: r.info,
      absent: r.absent,
      decodeRate: rate,
      announce: !!how.announce,
    });
    const msg = {
      cmd: 'voice',
      id,
      port: r.port,
      channels: r.channels,
      front: how.front,
      keepNext: !!how.keepNext,
      xfadeIn: !!how.xfadeIn,
      smart: !!how.smart,
      gain: o.gain?.(track, how.index ?? -1) ?? 1,
      silentFrames: r.absent ? Math.max(0, (track.duration || 0) - start) * rate : 0,
      pre: r.early.splice(0),
      granted: req.credit,
    };
    out.send(msg, r.port ? [r.port] : []);
    return { id };
  }

  /** @type {Map<number, (a: any) => void>} */
  const asked = new Map();
  let tags = 0;
  /**
   * B23: a seek inside what the playing voice already holds is a move in its buffer, with no
   * new FFmpeg (its start is most of a seek's time, and more than half on Windows). False when
   * the worklet does not hold the target; the caller then decodes from there.
   * @param {Track} track @param {number} to @param {number} my
   */
  async function seekIn(track, to, my) {
    const m = curId ? meta.get(curId) : null;
    const out = o.output();
    if (!m || !out || !curId || m.track !== track || to < m.offset) return false;
    const tag = ++tags;
    const a = await new Promise((res) => {
      asked.set(tag, res);
      out.send({ cmd: 'seekIn', id: curId, to: to - m.offset, tag });
      /* the worklet answers within a render quantum or two; a lost answer must not hold the seek */
      setTimeout(() => asked.delete(tag) && res(null), 250);
    });
    if (!a || !a.ok || my !== seekSeq) return !!(a && a.ok);
    base = { id: a.id, played: a.played, at: a.at };
    if (o.playing()) frozen = null;
    return true;
  }

  return {
    /** A track started by hand: the context follows its rate. @param {Track} track @param {number} start @param {(fileRate: number) => Promise<number>} ensure */
    async open(track, start, ensure) {
      preloadSeq++;
      seekSeq++;
      frozen = start;
      const p = attach(track, start, { rate: ensure, front: true });
      opening = p.catch(() => null);
      const r = await p;
      if (r.id) {
        for (const k of meta.keys()) if (k !== r.id) meta.delete(k);
        curId = r.id;
        nextId = null;
      }
      return r;
    },
    /** @param {Track} track @param {number} to */
    async seek(track, to) {
      const my = ++seekSeq;
      /* a seek right after a load (session restore) lands once that track is open */
      await opening;
      if (my !== seekSeq || !o.output()) return;
      frozen = to;
      if (await seekIn(track, to, my)) return;
      const r = await attach(track, to, { rate: rateNow(), front: true, keepNext: true, stale: () => my !== seekSeq });
      if (r.id) {
        if (curId) meta.delete(curId);
        curId = r.id;
      }
    },
    /** @param {Track} track @param {number} index @param {{xfade: boolean, smart: boolean}} plan */
    async preload(track, index, plan) {
      const n = nextId ? meta.get(nextId) : null;
      if (n && n.track === track && n.index === index) return;
      if (nextId) this.dropNext();
      if (nextId === '') return; /* one already on its way */
      nextId = '';
      const my = ++preloadSeq;
      const stale = () => my !== preloadSeq;
      const r = await attach(track, 0, { rate: rateNow(), front: false, index, announce: true, xfadeIn: plan.xfade, smart: plan.smart, stale });
      if (stale()) return;
      nextId = r.id || null;
      if (r.error) o.onError(track, r.error);
    },
    dropNext() {
      preloadSeq++;
      if (nextId) {
        o.output()?.send({ cmd: 'drop', id: nextId });
        meta.delete(nextId);
      }
      nextId = null;
    },
    /** @param {Track} track */
    skipTo(track) {
      const n = nextId ? meta.get(nextId) : null;
      if (!n || n.track !== track) return false;
      o.output()?.send({ cmd: 'skip' });
      return true;
    },
    clear() {
      preloadSeq++;
      seekSeq++;
      o.output()?.send({ cmd: 'clear' });
      meta.clear();
      curId = nextId = null;
      frozen = 0;
    },
    play() {
      const c = ctx();
      if (frozen !== null && curId && c) {
        const m = /** @type {Meta} */ (meta.get(curId));
        base = { id: curId, played: Math.max(0, frozen - m.offset) * c.sampleRate, at: c.currentTime * c.sampleRate };
      }
      frozen = null;
      o.output()?.send({ cmd: 'play' });
    },
    pause() {
      frozen = clock();
      o.output()?.send({ cmd: 'pause' });
    },
    /** @param {number} v */
    /** Every voice takes its gain again (B12: a loudness setting or the queue changed). */
    regain() {
      const out = o.output();
      if (out && o.gain) for (const [id, m] of meta) out.send({ cmd: 'gain', id, value: o.gain(m.track, m.index) });
    },
    setSpeed(v) {
      speed = v;
    },
    clock,
    duration,
    signal() {
      const m = curId ? meta.get(curId) : null;
      return { info: m?.info || null, absent: !!m?.absent, decodeRate: m?.decodeRate || 0 };
    },
    /** @param {any} d */
    onWorklet(d) {
      if (d.ev === 'start') {
        const m = meta.get(d.id);
        if (!m) return;
        if (d.id === nextId || m.announce) {
          if (curId && curId !== d.id) meta.delete(curId);
          curId = d.id;
          nextId = null;
          m.announce = false;
          o.onStart(m.track, m.index);
        }
        if (d.id !== curId) return;
        base = { id: d.id, played: 0, at: d.at };
        /* paused, the clock already holds where open or seek put it (a seek may be on its way) */
        if (o.playing()) frozen = null;
      } else if (d.ev === 'seekIn') {
        const res = asked.get(d.tag);
        if (res) (asked.delete(d.tag), res(d));
      } else if (d.ev === 'pos') {
        if (d.id === curId) base = { id: d.id, played: d.played, at: d.at };
      } else if (d.ev === 'ended') {
        const m = meta.get(d.id);
        if (m && d.error) o.onError(m.track, d.error);
      } else if (d.ev === 'sound') {
        /* how long before this message arrived the sample was rendered (the main thread may be busy) */
        const c = ctx();
        o.onSound?.(c ? Math.max(0, c.currentTime - d.at / c.sampleRate) : 0);
      } else if (d.ev === 'drained') {
        const m = curId ? meta.get(curId) : null;
        frozen = m ? duration(m.track) : 0;
        o.onDrained();
      }
    },
  };
}
