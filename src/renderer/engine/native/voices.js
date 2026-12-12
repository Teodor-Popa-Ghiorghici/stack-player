/* The engine's voices on the native path (B20): the same interface as ../voices.js, but
   the PCM goes from FFmpeg in main straight to stack-out; this side only keeps the clock
   and tells the engine when a track starts or the queue runs dry. */

/** @typedef {import('../../../contracts/library.js').Track} Track */
/** @typedef {import('../../../main/decode/info.js').SourceInfo} SourceInfo */
/** @typedef {import('../../../shared/signalpath/stages.js').NativeDesc} NativeDesc */
/**
 * @typedef {object} OutputBridge
 * @property {() => {available: boolean, from: string | null, platform: string}} config
 * @property {(method: string, arg?: any) => Promise<any>} call
 * @property {(fn: (e: any) => void) => () => void} on
 * @typedef {{code: string, msg: string, holder?: string | null, track: Track | null, at: number}} Fallback
 */

/**
 * @param {{bridge: OutputBridge, source: (t: Track) => Promise<any>, mode: () => 'exclusive' | 'bitperfect',
 *   log: (lvl: any, msg: string, data?: any) => void,
 *   onStart: (t: Track, index: number) => void, onDrained: () => void, onError: (t: Track, m: string) => void,
 *   onSound?: (ago: number) => void, onFallback: (f: Fallback) => void}} o
 */
export function createNativeVoices(o) {
  /** @type {Map<string, {track: Track, index: number, info: SourceInfo | null, desc: NativeDesc | null}>} */
  const meta = new Map();
  let ids = 0;
  /** @type {string | null} */ let curId = null;
  /** @type {string | null} */ let nextId = null;
  /** @type {number | null} the clock while paused or stopped */
  let frozen = 0;
  let base = { sec: 0, at: 0 };
  let preloadSeq = 0;

  const duration = (/** @type {Track | null} */ t) => {
    const m = curId ? meta.get(curId) : null;
    if (m && t && m.track === t && m.info?.duration) return m.info.duration;
    return t?.duration || 0;
  };
  function clock() {
    if (frozen !== null) return frozen;
    const m = curId ? meta.get(curId) : null;
    const since = Math.min(0.25, (performance.now() - base.at) / 1000);
    return Math.min(base.sec + since, duration(m?.track || null) || Infinity);
  }
  /** a file on disk, or null: imported bytes and the fake library's tracks have none */
  const pathOf = async (/** @type {Track} */ t) => {
    const src = await o.source(t).catch(() => null);
    return src && !src.bytes && !src.key && src.path ? String(src.path) : null;
  };
  const fallback = (/** @type {any} */ r, /** @type {Track | null} */ track, /** @type {number} */ at) =>
    o.onFallback({ code: String(r?.code || 'open'), msg: String(r?.msg || ''), holder: r?.holder ?? null, track, at });

  o.bridge.on((e) => {
    if (e.ev === 'pos') {
      if (e.id === curId && frozen === null) base = { sec: e.sec, at: performance.now() };
    } else if (e.ev === 'start') {
      const m = meta.get(e.id);
      if (!m) return;
      if (curId && curId !== e.id) meta.delete(curId);
      curId = e.id;
      nextId = null;
      base = { sec: 0, at: performance.now() };
      o.onStart(m.track, m.index);
    } else if (e.ev === 'drained') {
      const m = curId ? meta.get(curId) : null;
      frozen = m ? duration(m.track) : 0;
      o.onDrained();
    } else if (e.ev === 'sound') o.onSound?.(0);
    else if (e.ev === 'error') {
      const m = meta.get(e.id);
      if (m) o.onError(m.track, String(e.message || 'decode failed'));
    } else if (e.ev === 'recovering') o.log('warn', `native output: ${e.msg}, reopening`);
    else if (e.ev === 'fallback') {
      /* a next track the device refused starts in Shared from its beginning */
      const m = meta.get(e.id);
      if (m && e.id === nextId) o.onStart(m.track, m.index);
      fallback(e, m?.track || null, e.id === nextId ? 0 : clock());
    }
  });

  return {
    native: true,
    /** @param {Track} track @param {number} start @returns {Promise<{id?: string, error?: string, fallback?: any}>} */
    async open(track, start) {
      preloadSeq++;
      frozen = start;
      const path = await pathOf(track);
      if (!path) return { fallback: { code: 'nofile', msg: '' } };
      const id = `n${++ids}`;
      const r = await o.bridge.call('open', { id, path, start, mode: o.mode() });
      if (!r?.ok) return { fallback: r };
      meta.clear();
      meta.set(id, { track, index: -1, info: r.info, desc: r });
      curId = id;
      nextId = null;
      return { id };
    },
    async play() {
      const at = frozen ?? clock();
      base = { sec: at, at: performance.now() };
      frozen = null;
      const r = await o.bridge.call('play');
      if (r && !r.ok) {
        frozen = at;
        const m = curId ? meta.get(curId) : null;
        fallback(r, m?.track || null, at);
      } else if (r?.fmt && curId) /** @type {any} */ (meta.get(curId)).desc = r;
    },
    pause() {
      frozen = clock();
      void o.bridge.call('pause').then((r) => typeof r?.sec === 'number' && frozen !== null && (frozen = r.sec));
    },
    /** @param {Track} _t @param {number} to */
    async seek(_t, to) {
      if (frozen !== null) frozen = to;
      else base = { sec: to, at: performance.now() };
      await o.bridge.call('seek', to);
    },
    /** @param {Track} track @param {number} index */
    async preload(track, index) {
      const n = nextId ? meta.get(nextId) : null;
      if (n && n.track === track && n.index === index) return;
      if (nextId === '') return;
      nextId = '';
      const my = ++preloadSeq;
      const path = await pathOf(track);
      const id = `n${++ids}`;
      const r = path ? await o.bridge.call('preload', { id, path, mode: o.mode() }) : null;
      if (my !== preloadSeq) return;
      if (!r?.ok) {
        nextId = null;
        return o.onError(track, path ? String(r?.msg || 'cannot play') : 'not a file on this computer (native output)');
      }
      meta.set(id, { track, index, info: r.info, desc: r });
      nextId = id;
    },
    dropNext() {
      preloadSeq++;
      if (nextId) meta.delete(nextId);
      if (nextId !== null) void o.bridge.call('dropNext');
      nextId = null;
    },
    skipTo: () => false,
    clear() {
      preloadSeq++;
      void o.bridge.call('clear');
      meta.clear();
      curId = nextId = null;
      frozen = 0;
    },
    regain() {},
    setSpeed() {},
    clock,
    duration,
    signal() {
      const m = curId ? meta.get(curId) : null;
      return { info: m?.info || null, absent: false, decodeRate: m?.desc?.fmt?.rate || 0 };
    },
    /** What the device was given, for the signal path. @returns {NativeDesc | null} */
    desc: () => (curId ? meta.get(curId)?.desc || null : null),
    onWorklet() {},
  };
}
