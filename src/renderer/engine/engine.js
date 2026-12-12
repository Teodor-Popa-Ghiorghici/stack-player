/* The playback engine (B09): FFmpeg decodes in the main process, an AudioWorklet plays,
   the legacy DSP chain shapes the sound. This file is the contract (src/contracts/engine.js)
   plus the extras the rack face draws from (analysers, params, peaks, duration). */
import { createBus } from '../../contracts/events.js';
import { createQueue } from '../../shared/queue/queue.js';
import { defaultParams } from './chain/chain.js';
import { createOutput, createSleeper } from './output.js';
import { createDecodeClient } from './decode-client.js';
import { joinPlan, clampSeconds } from './xfade.js';
import { buildStages } from './stages.js';
import { createVoices } from './voices.js';
import { listDevices, useDevice } from './devices.js';
import { createPeaks } from './peaks.js';

/** @typedef {import('../../contracts/engine.js').Engine} Engine */
/** @typedef {import('../../contracts/engine.js').PlayState} PlayState */
/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {{path?: string, bytes?: ArrayBuffer, key?: string, name?: string}} Source */

/**
 * @param {{decode?: import('./decode-client.js').DecodeBridge, testMode?: boolean,
 *   source?: (t: Track) => Promise<Source | null>,
 *   xfade?: () => {mode: 'fixed' | 'smart', seconds: number},
 *   device?: {get: () => string, set: (id: string) => void},
 *   log?: (lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void}} [o]
 */
export function createEngine(o = {}) {
  const log = o.log || (() => {});
  const client = createDecodeClient(o.decode);
  const sink = client.config().sink;
  const source = o.source || (async (/** @type {Track} */ t) => ({ path: t.path }));
  const xfadeCfg = o.xfade || (() => ({ mode: /** @type {'fixed'} */ ('fixed'), seconds: 1.6 }));
  /** @type {Engine['events']} */ const events = createBus();
  const q = createQueue();
  const P = defaultParams();
  /** @type {any} B12 loudness (setLoudness): the gain per track, the stage around the chain */
  let L = null;
  /** @type {any} B17 EQ (setEq): the stage at the chain's input, its signal-path entries */
  let EQ = null;
  const T = { repeat: 0, shuffle: false, fade: true, auto: true };
  /** @type {import('./output.js').Output | null} */
  let out = null;
  /** @type {Promise<import('./output.js').Output> | null} */
  let building = null;
  let deviceRate = 0;
  /** @type {string | null} read on first use: settings load after the engine is made */
  let device = null;
  const dev = () => (device ??= o.device?.get() || '');
  /** @type {PlayState} */
  let st = 'idle';
  /** @type {Track | null} */
  let cur = null;
  let seq = 0;
  let wantPlay = false; /* a play asked for while the track loads */
  const willPlay = () => st === 'playing' || (st === 'loading' && wantPlay); /* a skip then keeps playing */
  const peaks = createPeaks(source, client);
  /** @type {ReturnType<typeof setInterval> | null} */
  let ticker = null;

  const sleepSoon = createSleeper(() => out, () => st === 'playing');
  /** @param {PlayState} s */
  const setState = (s) => {
    if (st === s) return;
    st = s;
    events.emit('state', { state: s });
    if (s !== 'playing' && s !== 'loading') sleepSoon();
    if (s === 'playing' && !ticker) ticker = setInterval(tick, 250);
    if (s !== 'playing' && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  };
  const emitQueue = () => events.emit('queue', { tracks: q.list(), index: q.index() });

  /** An output at `rate` (0: the device's own), rebuilt only when the rate differs. @param {number} rate */
  async function output(rate) {
    if (building) await building.catch(() => null);
    if (out && (!rate || out.ctx.sampleRate === rate)) return out;
    const old = out;
    out = null;
    building = createOutput({ rate, sink: sink || dev(), testMode: !!o.testMode, stage: L && ((c, ch) => L.stage(c, ch)), eq: EQ && ((c, ch) => EQ.stage(c, ch)) });
    try {
      out = await building;
    } finally {
      building = null;
    }
    /* the old worklet's voices end their FFmpeg sessions before its context goes */
    if (old) old.send({ cmd: 'clear' }), old.close();
    if (!rate) deviceRate = out.ctx.sampleRate;
    out.chain.apply(P);
    out.send({ cmd: 'speed', value: P.speed });
    out.send({ cmd: 'xfade', frames: Math.round(clampSeconds(xfadeCfg().seconds) * out.ctx.sampleRate) });
    out.node.port.onmessage = (e) => voices.onWorklet(e.data);
    events.emit('output', { rate: out.ctx.sampleRate });
    return out;
  }

  /** @type {any} B20: setRoute() may swap in voices that pick Web Audio or the native path */
  const vh = {
    client,
    source,
    output: () => out,
    playing: () => st === 'playing',
    log,
    gain: (t, i) => (L ? L.gain(t, q.list(), i < 0 ? q.index() : i) : 1),
    onStart(track, index) {
      if (index >= 0) q.jump(index);
      cur = track;
      events.emit('track', { track, index: q.index() });
      peaks.fetch(track);
    },
    onDrained() {
      setState('ended');
    },
    onError(track, message) {
      events.emit('error', { message: `${track.title}: ${message}` });
    },
    /* play or seek to sound, plus what the device adds after the context (perf probes) */
    onSound(ago) {
      if (!mark) return;
      const lat = /** @type {any} */ (out?.ctx)?.outputLatency || 0;
      events.emit('audible', { what: mark.what, ms: performance.now() - mark.t - ago * 1000 + lat * 1000 });
      mark = null;
    },
  };
  let voices = createVoices(vh);
  /** @type {{what: string, t: number} | null} */
  let mark = null;

  /* what plays when this track ends: decided once by the queue, decoded ahead */
  function tick() {
    if (st !== 'playing' || !cur || (!out && !voices.native)) return;
    if (out && out.ctx.state !== 'running') out.ctx.resume().catch(() => {});
    /* AUTO off: the track ends and the player stops (repeat one still loops, via the queue) */
    if (!T.auto && T.repeat !== 2) return;
    const left = e.duration() - voices.clock();
    const ni = q.peekNext();
    if (ni < 0 || left > 20) return;
    const next = q.list()[ni];
    const plan = joinPlan({ fade: T.fade, mode: xfadeCfg().mode, a: cur, b: next });
    voices.preload(next, ni, plan);
  }

  /** @param {Track} track @param {boolean} [autoplay] @param {number} [at] seconds in (B20 reroute) */
  async function start(track, autoplay = false, at = 0) {
    const my = ++seq;
    wantPlay = autoplay;
    cur = track;
    events.emit('track', { track, index: q.index() });
    setState('loading');
    /* the DSP chain's filters need 44.1 kHz or more; a lower-rate file is resampled to it */
    const r = await voices.open(track, at, async (rate) => (await output(rate && rate < 44100 ? 44100 : rate)).ctx.sampleRate);
    if (my !== seq) return;
    if (r.error) return void (setState('error'), events.emit('error', { message: `${track.title}: ${r.error}` }));
    peaks.fetch(track);
    setState('paused');
    if (wantPlay) await e.play();
  }

  /** @param {number} i @param {boolean} autoplay */
  async function goTo(i, autoplay) {
    if (i < 0) return false;
    const t = q.list()[i];
    /* the preloaded next track starts at once, without a new decode */
    if (voices.skipTo(t)) {
      if (autoplay && st !== 'playing') await e.play();
      return true;
    }
    await start(t, autoplay);
    return true;
  }

  const invalidate = () => voices.dropNext();

  /** @type {Engine & Record<string, any>} */
  const e = {
    events,
    load: (track) => start(track),
    async play() {
      if (!cur || (st === 'loading' && (wantPlay = true))) return;
      if (st !== 'playing') mark = { what: 'play', t: performance.now() };
      if (st === 'ended') await start(cur);
      if (st === 'error') return;
      const o2 = voices.native ? null : out || (await output(0));
      if (o2 && o2.ctx.state !== 'running') await o2.ctx.resume().catch(() => {});
      voices.play();
      setState('playing');
      events.emit('played', { track: cur });
    },
    pause() {
      if (st !== 'playing') return void (wantPlay = false);
      voices.pause();
      setState('paused');
    },
    seek(s) {
      if (!cur) return;
      const to = Math.max(0, Math.min(e.duration() - 0.05, s));
      if (st === 'playing') mark = { what: 'seek', t: performance.now() };
      void voices.seek(cur, to);
      events.emit('seeked', { pos: to });
    },
    clock: () => voices.clock(),
    state: () => st,
    willPlay,
    current: () => cur,
    queue: {
      async set(tracks, startAt = 0) {
        const i = q.set(tracks, startAt);
        emitQueue();
        if (i >= 0) await start(q.list()[i]);
        else void (seq++, voices.clear(), (cur = null), setState('idle'));
      },
      /* any change to the order: the decided next track is decoded again */
      add: (tracks, at) => (q.add(tracks, at), invalidate(), emitQueue()),
      remove: (i) => (q.remove(i), invalidate(), emitQueue()),
      move: (from, to) => (q.move(from, to), invalidate(), emitQueue()),
      next: () => goTo(q.next(), willPlay()),
      prev: () => goTo(q.prev(), willPlay()),
      list: () => q.list(),
      index: () => q.index(),
    },
    devices: () => listDevices(sink),
    /** The output device in use ('' is the system default). */
    device: () => dev(),
    async setDevice(id) {
      device = id === 'default' ? '' : id;
      o.device?.set(device);
      if (sink !== 'none') await useDevice(out?.ctx, device, log);
    },
    // prettier-ignore
    stages: () => buildStages({ ...voices.signal(), ctxRate: out?.ctx.sampleRate || 0, deviceRate, params: P, device: dev(), sink, loud: L?.stages(cur, q.list(), q.index()), eq: EQ?.stages() }),
    setParam(stage, key, value) {
      if (stage === 'transport') {
        /** @type {any} */ (T)[key] = value;
        if (key === 'repeat') q.setRepeat(value === 2 ? 'one' : value === 1 ? 'all' : 'off');
        if (key === 'shuffle') q.setShuffle(!!value);
        invalidate();
        return;
      }
      /** @type {any} */ (P)[key] = Array.isArray(value) ? [...value] : value;
      if (key === 'speed') {
        out?.send({ cmd: 'speed', value: P.speed });
        voices.setSpeed(P.speed);
      }
      out?.chain.apply(P);
    },
    setVolume(v) {
      P.vol = Math.max(0, Math.min(1.5, v));
      out?.chain.apply(P);
    },
    /** Crossfade setting changed. */
    applyXfade() {
      out?.send({ cmd: 'xfade', frames: Math.round(clampSeconds(xfadeCfg().seconds) * out.ctx.sampleRate) });
      invalidate();
    },
    /* extras the rack face reads (not part of the contract) */
    get ctx() {
      return out?.ctx || { sampleRate: 0, currentTime: 0 };
    },
    analysers: { get an() { return out?.chain.N.an; }, get anL() { return out?.chain.N.anL; }, get anR() { return out?.chain.N.anR; } }, // prettier-ignore
    /** B12: loudness (src/renderer/engine/loudness/), set before the output opens */
    setLoudness: (/** @type {any} */ l) => void (L = l),
    get loudness() { return L; }, // prettier-ignore
    /** B17: the parametric EQ (src/renderer/engine/eq/), set before the output opens */
    setEq: (/** @type {any} */ x) => void (EQ = x),
    get eq() { return EQ; }, // prettier-ignore
    /** B12: a gain setting or the queue changed: every voice takes its gain again */
    regain: () => voices.regain(),
    params: () => P,
    transportOpts: () => T,
    duration: () => voices.duration(cur),
    peaks: () => peaks.of(cur),
    /** Opens the output ahead of the first play, so play does not wait for it. */
    warm: async () =>
      voices.wants?.() ||
      output(0).then(() => {
        if (st !== 'playing') sleepSoon();
      }),
    /** B20: moves the track between Web Audio and the native path, at the same place */
    async reroute(/** @type {number | undefined} */ at) {
      const t = cur, pos = at ?? voices.clock(), was = willPlay(); // prettier-ignore
      void (seq++, voices.clear(), voices.wants?.() && (out?.close(), (out = null)));
      if (t) await start(t, was, pos);
    },
    /** B20: the voices to use, made from the Web Audio hooks (set before the first track) */
    setRoute: (/** @type {(h: any, mk: typeof createVoices) => any} */ f) => void (voices = f(vh, createVoices)),
    route: () => voices,
    close() {
      seq++;
      voices.clear();
      if (ticker) clearInterval(ticker);
      out?.close();
      out = null;
    },
  };
  return e;
}
