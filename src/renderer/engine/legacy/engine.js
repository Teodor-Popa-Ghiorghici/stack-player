/* LegacyEngine: the gift's decodeAudioData playback (apps/hifi/index.js "transport" and
   keep.js), wrapped in the engine contract so the rest of the app only talks to the
   contract. B09 replaces it with the FFmpeg sidecar engine. Extras beyond the contract
   (analysers, peaks, duration, params) are what the rack face draws from. */
import { createBus } from '../../../contracts/events.js';
import { createChain, defaultParams, stagesOf } from './chain.js';
import { createDiscs } from './discs.js';
import { plan, XFADE, PRELOAD } from './keep.js';

/** @typedef {import('../../../contracts/engine.js').Engine} Engine */
/** @typedef {import('../../../contracts/engine.js').PlayState} PlayState */
/** @typedef {import('../../../contracts/library.js').Track} Track */
/** @typedef {import('./chain.js').ChainParams} ChainParams */
/** @typedef {{repeat: number, shuffle: boolean, fade: boolean, auto: boolean}} TransportOpts */

/**
 * @param {{ctx?: AudioContext, source?: (t: Track) => Promise<ArrayBuffer | null>,
 *   log?: (lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void}} [o]
 */
export function createLegacyEngine(o = {}) {
  const ctx = o.ctx || new AudioContext();
  const log = o.log || (() => {});
  const chain = createChain(ctx);
  const discs = createDiscs({ ctx, source: o.source || (async () => null), log });
  /** @type {Engine['events']} */
  const events = createBus();
  const P = defaultParams();
  /** @type {TransportOpts} */
  const T = { repeat: 0, shuffle: false, fade: true, auto: true };
  /** @type {Track[]} */
  let q = [];
  let idx = -1;
  /** @type {Track | null} */
  let cur = null;
  /** @type {PlayState} */
  let st = 'idle';
  let seekBase = 0,
    crossed = false,
    failRun = 0,
    loadSeq = 0,
    upNext = -1;
  /** @type {import('./discs.js').Voice[]} */
  let voices = [];
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;

  /** @param {PlayState} s */
  const setState = (s) => {
    if (st === s) return;
    st = s;
    events.emit('state', { state: s });
    if (s === 'playing' && !timer) timer = setInterval(transport, 250);
    if (s !== 'playing' && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
  const voice = () => (voices.length ? voices[voices.length - 1] : null);
  const dur = () => (cur ? discs.duration(discs.of(cur), cur) : 0);
  const pos = () => {
    const v = voice();
    if (st !== 'playing' || !v) return seekBase;
    return Math.min(dur(), (ctx.currentTime - v.at) * P.speed + v.off);
  };
  /** @param {number} fade */
  const hush = (fade) => {
    voices.forEach((v) => discs.killVoice(v, fade));
    voices = [];
  };
  /* the audio context can be put to sleep (a laptop lid, the system's own idea of saving power) */
  const wake = () => {
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  };
  const emitQueue = () => events.emit('queue', { tracks: [...q], index: idx });

  /** What plays after this disc: shuffle picks another, otherwise the next, round the end. */
  function nextIndex() {
    if (!q.length) return -1;
    if (T.shuffle && q.length > 1) {
      let n;
      do {
        n = Math.floor(Math.random() * q.length);
      } while (n === idx);
      return n;
    }
    return (idx + 1) % q.length;
  }

  /** @param {number} i @param {boolean} autoplay */
  async function goTo(i, autoplay) {
    if (i < 0 || i >= q.length) return false;
    idx = i;
    await e.load(q[i]);
    if (autoplay) await e.play();
    return true;
  }

  function transport() {
    if (st !== 'playing' || !cur) return;
    wake();
    const p = pos(),
      d = dur(),
      c = cur;
    const ni = q.length > 1 && T.repeat !== 2 ? peekNext() : -1;
    if (d && q.length > 1 && (d - p) / P.speed < PRELOAD && T.repeat !== 2 && ni >= 0)
      discs.ensure(q[ni]);
    const nd = ni >= 0 ? discs.of(q[ni]) : null;
    const act = plan({
      playing: true,
      pos: p,
      dur: d,
      repeat: T.repeat,
      count: q.length,
      crossed,
      fade: T.fade,
      auto: T.auto,
      nextReady: !!(nd && (nd.buf || nd.silent) && q[ni] !== c),
    });
    if (act === 'xfade' && nd) {
      const old = voice();
      voices.push(discs.startVoice(q[ni], nd, chain.input, 0, XFADE * 0.8, P.speed));
      if (old) {
        discs.killVoice(old, XFADE * 0.8);
        voices = voices.filter((v) => v !== old);
      }
      idx = ni;
      cur = q[ni];
      seekBase = 0;
      crossed = false;
      upNext = -1;
      events.emit('track', { track: cur, index: idx });
      discs.trim([discs.of(cur)]);
    } else if (act === 'again') {
      seekBase = 0;
      e.play();
    } else if (act === 'next') {
      upNext = -1;
      e.queue.next();
    } else if (act === 'stop') {
      hush(0.05);
      seekBase = 0;
      setState('ended');
    }
  }
  /* what plays next is decided once, so the preload reads the disc that will really come */
  const peekNext = () => {
    if (upNext < 0 || upNext >= q.length) upNext = nextIndex();
    return upNext;
  };

  /** @type {Engine & Record<string, any>} */
  const e = {
    events,
    async load(track) {
      const seq = ++loadSeq;
      hush(0.12);
      cur = track;
      seekBase = 0;
      crossed = false;
      upNext = -1;
      events.emit('track', { track, index: idx });
      setState('loading');
      const d = await discs.ensure(track);
      if (seq !== loadSeq) return;
      if (d.missing) {
        setState('error');
        events.emit('error', { message: `could not read ${track.title}` });
        return;
      }
      setState('paused');
    },
    async play() {
      if (!cur) return;
      wake();
      const t = cur,
        d = await discs.ensure(t);
      if (t !== cur) return;
      if (d.missing) {
        /* one that will not read must not stop the music: on to the next, unless the whole queue is like that */
        if (++failRun < q.length) {
          await goTo(nextIndex(), true);
          return;
        }
        failRun = 0;
        setState('error');
        return;
      }
      if (seekBase >= dur() - 0.03) seekBase = 0;
      hush(0.05);
      voices.push(discs.startVoice(t, d, chain.input, seekBase, 0.04, P.speed));
      failRun = 0;
      setState('playing');
      events.emit('played', { track: t });
    },
    pause() {
      if (st !== 'playing') return;
      seekBase = pos();
      hush(0.05);
      setState('paused');
    },
    seek(s) {
      if (!cur) return;
      seekBase = Math.max(0, Math.min(dur() - 0.05, s));
      if (st === 'playing') {
        hush(0.05);
        voices.push(discs.startVoice(cur, discs.of(cur), chain.input, seekBase, 0.04, P.speed));
      }
      events.emit('seeked', { pos: seekBase });
    },
    clock() {
      transport();
      return pos();
    },
    state: () => st,
    current: () => cur,
    queue: {
      async set(tracks, start = 0) {
        q = [...tracks];
        idx = q.length ? Math.max(0, Math.min(start, q.length - 1)) : -1;
        emitQueue();
        if (idx >= 0) await e.load(q[idx]);
        else {
          hush(0.05);
          cur = null;
          setState('idle');
        }
      },
      add(tracks, at = q.length) {
        q.splice(at, 0, ...tracks);
        if (idx >= at) idx += tracks.length;
        upNext = -1;
        emitQueue();
      },
      remove(i) {
        if (i < 0 || i >= q.length) return;
        q.splice(i, 1);
        if (i < idx) idx--;
        if (idx >= q.length) idx = q.length - 1;
        upNext = -1;
        emitQueue();
      },
      move(from, to) {
        if (from < 0 || from >= q.length || to < 0 || to >= q.length) return;
        const [t] = q.splice(from, 1);
        q.splice(to, 0, t);
        if (idx === from) idx = to;
        else if (from < idx && to >= idx) idx--;
        else if (from > idx && to <= idx) idx++;
        upNext = -1;
        emitQueue();
      },
      async next() {
        const playing = st === 'playing';
        return goTo(peekNext(), playing);
      },
      async prev() {
        const playing = st === 'playing';
        return goTo(q.length ? (idx - 1 + q.length) % q.length : -1, playing);
      },
      list: () => [...q],
      index: () => idx,
    },
    devices: async () => [{ id: 'default', label: 'System output (Web Audio)', kind: 'shared' }],
    async setDevice() {},
    stages: () => stagesOf(P, ctx.sampleRate),
    setParam(stage, key, value) {
      if (stage === 'transport') /** @type {any} */ (T)[key] = value;
      else /** @type {any} */ (P)[key] = Array.isArray(value) ? [...value] : value;
      if (key === 'speed')
        voices.forEach((v) => {
          if (v.src) v.src.playbackRate.setTargetAtTime(P.speed, ctx.currentTime, 0.05);
        });
      if (key === 'shuffle') upNext = -1;
      chain.apply(P);
    },
    setVolume(v) {
      P.vol = Math.max(0, Math.min(1.5, v));
      chain.apply(P);
    },
    /* extras the rack face reads (not part of the contract) */
    ctx,
    analysers: { an: chain.N.an, anL: chain.N.anL, anR: chain.N.anR },
    params: () => P,
    transportOpts: () => T,
    duration: dur,
    peaks: () => (cur ? discs.of(cur).peaks : null),
    close() {
      hush(0.02);
      if (timer) clearInterval(timer);
      chain.close();
      ctx.close().catch(() => {});
    },
  };
  chain.apply(P);
  return e;
}
