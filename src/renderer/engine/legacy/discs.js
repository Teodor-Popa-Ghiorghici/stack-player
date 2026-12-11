/* Decoded discs and the voices that play them (the gift's ensureBuf/readBuf, startVoice,
   killVoice and trim, apps/hifi/index.js). One decode job per disc, shared by whoever
   asks: the preload, the play button and the end of the last disc. */
import { analysePeaks } from './rooms.js';
import { evictions } from './keep.js';

/**
 * @typedef {import('../../../contracts/library.js').Track} Track
 * @typedef {{id: string, buf: AudioBuffer | null, peaks: Float32Array | null, used: number,
 *   missing: boolean, silent: boolean, job: Promise<Disc> | null}} Disc
 * @typedef {{src: AudioBufferSourceNode | null, gain: GainNode, track: Track, disc: Disc,
 *   at: number, off: number}} Voice
 */

/**
 * @param {{ctx: BaseAudioContext, source: (t: Track) => Promise<ArrayBuffer | null>,
 *   log: (lvl: 'debug' | 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void}} o
 */
export function createDiscs({ ctx, source, log }) {
  /** @type {Map<string, Disc>} */
  const all = new Map();

  /** @param {Track} t @returns {Disc} */
  const of = (t) => {
    let d = all.get(t.id);
    if (!d)
      all.set(
        t.id,
        (d = {
          id: t.id,
          buf: null,
          peaks: null,
          used: 0,
          missing: false,
          silent: false,
          job: null,
        }),
      );
    return d;
  };

  /** @param {Track} t @returns {Promise<Disc>} */
  function ensure(t) {
    const d = of(t);
    if (d.buf || d.silent || d.missing) return Promise.resolve(d);
    if (!d.job)
      d.job = read(t, d).finally(() => {
        d.job = null;
      });
    return d.job;
  }

  /** @param {Track} t @param {Disc} d */
  async function read(t, d) {
    /** @type {ArrayBuffer | null} */
    let ab = null;
    try {
      ab = await source(t);
    } catch (e) {
      ab = null;
    }
    if (!ab) {
      /* nothing to read on this machine yet (the fake library's tracks): the disc plays
         as silence for its tagged length, so the clock, the queue and the face still run */
      d.silent = true;
      log('debug', 'legacy engine: no file for track, playing silence', { id: t.id });
      return d;
    }
    try {
      const buf = await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
      d.buf = buf;
      d.peaks = analysePeaks(buf, 480);
      d.used = performance.now();
    } catch (e) {
      d.missing = true;
      log('warn', 'legacy engine: could not decode', { id: t.id, path: t.path });
    }
    return d;
  }

  /** @param {Disc} d @param {Track} t */
  const duration = (d, t) => (d.buf ? d.buf.duration : t.duration || 0);

  /** @param {Track} track @param {Disc} disc @param {AudioNode} into @param {number} offset @param {number} fade @param {number} speed @returns {Voice} */
  function startVoice(track, disc, into, offset, fade, speed) {
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(fade > 0 ? 0.0001 : 1, ctx.currentTime);
    if (fade > 0) gn.gain.linearRampToValueAtTime(1, ctx.currentTime + fade);
    gn.connect(into);
    /** @type {AudioBufferSourceNode | null} */
    let src = null;
    if (disc.buf) {
      src = ctx.createBufferSource();
      src.buffer = disc.buf;
      src.playbackRate.value = speed;
      src.connect(gn);
      src.start(ctx.currentTime, Math.max(0, Math.min(disc.buf.duration - 0.02, offset)));
    }
    disc.used = performance.now();
    return { src, gain: gn, track, disc, at: ctx.currentTime, off: offset };
  }

  /** @param {Voice} v @param {number} fade */
  function killVoice(v, fade) {
    const t = ctx.currentTime;
    try {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), t);
      v.gain.gain.linearRampToValueAtTime(0, t + fade);
      if (v.src) v.src.stop(t + fade + 0.02);
    } catch (e) {}
    setTimeout(
      () => {
        try {
          if (v.src) v.src.disconnect();
          v.gain.disconnect();
        } catch (e) {}
      },
      (fade + 0.2) * 1000,
    );
  }

  /** Let go of decoded discs that are not on or coming, oldest first. @param {Disc[]} keep */
  function trim(keep) {
    evictions([...all.values()], keep).forEach((d) => {
      d.buf = null;
    });
  }

  return { of, ensure, duration, startVoice, killVoice, trim };
}
