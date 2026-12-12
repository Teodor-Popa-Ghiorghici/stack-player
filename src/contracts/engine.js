/* Playback engine. Real versions: B02 (LegacyEngine, decodeAudioData) and B09 (FFmpeg
   sidecar -> AudioWorklet). NullEngine below plays nothing but keeps a correct clock
   and queue, so UI, lyrics and tests can be built before any audio exists. */
import { createBus } from './events.js';

/** @typedef {import('./library.js').Track} Track */
/** @typedef {'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'} PlayState */
/** @typedef {{id: string, label: string, kind: 'shared' | 'exclusive' | 'none'}} Device */
/**
 * A stage of the signal path, shown in the signal-path view (B20).
 * @typedef {{id: string, label: string, active: boolean, bitPerfect: boolean, detail?: string, reason?: string}} Stage
 *   reason (B20): why the stage does or does not touch the sound, for the signal-path panel
 */
/**
 * @typedef {object} EngineEvents
 * @property {{state: PlayState}} state
 * @property {{track: Track | null, index: number}} track
 * @property {{tracks: Track[], index: number}} queue
 * @property {{pos: number}} seeked
 * @property {{message: string}} error
 */
/**
 * @typedef {object} Engine
 * @property {(track: Track) => Promise<void>} load         replaces the current track (queue untouched)
 * @property {() => Promise<void>} play
 * @property {() => void} pause
 * @property {(seconds: number) => void} seek
 * @property {() => number} clock      seconds into the current track, from the audio clock
 * @property {() => PlayState} state
 * @property {() => Track | null} current
 * @property {{set: (tracks: Track[], start?: number) => Promise<void>, add: (tracks: Track[], at?: number) => void, remove: (index: number) => void, move: (from: number, to: number) => void, next: () => Promise<boolean>, prev: () => Promise<boolean>, list: () => Track[], index: () => number}} queue
 * @property {() => Promise<Device[]>} devices
 * @property {(id: string) => Promise<void>} setDevice
 * @property {() => Stage[]} stages
 * @property {(stage: string, key: string, value: unknown) => void} setParam   DSP parameters by stage id
 * @property {(v: number) => void} setVolume   0..1, linear
 * @property {import('./events.js').Bus<EngineEvents & Record<string, unknown>>} events
 * @property {() => boolean} [willPlay]   playing, or loading a track that will play (B09)
 */

/**
 * @param {{now?: () => number}} [opts]  now() in ms; injectable so tests control time
 * @returns {Engine}
 */
export function createNullEngine(opts = {}) {
  const now =
    opts.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  /** @type {Engine['events']} */
  const events = createBus();
  /** @type {Track[]} */
  let q = [];
  let idx = -1;
  /** @type {Track | null} */
  let cur = null;
  /** @type {PlayState} */
  let st = 'idle';
  let base = 0; /* seconds at startedAt */
  let startedAt = 0;
  let device = 'none';

  /** @param {PlayState} s */
  const setState = (s) => {
    if (st !== s) events.emit('state', { state: (st = s) });
  };
  const pos = () => {
    if (!cur) return 0;
    const p = st === 'playing' ? base + (now() - startedAt) / 1000 : base;
    return Math.min(p, cur.duration);
  };
  const emitQueue = () => events.emit('queue', { tracks: [...q], index: idx });

  /** @type {Engine} */
  const e = {
    events,
    async load(track) {
      cur = track;
      base = 0;
      startedAt = now();
      events.emit('track', { track, index: idx });
      setState('paused');
    },
    async play() {
      if (!cur) return;
      if (st === 'playing') return;
      if (pos() >= cur.duration) base = 0;
      startedAt = now();
      setState('playing');
    },
    pause() {
      if (st !== 'playing') return;
      base = pos();
      setState('paused');
    },
    seek(s) {
      if (!cur) return;
      base = Math.max(0, Math.min(s, cur.duration));
      startedAt = now();
      events.emit('seeked', { pos: base });
    },
    clock() {
      const p = pos();
      if (cur && st === 'playing' && p >= cur.duration) {
        base = cur.duration;
        setState('ended');
      }
      return p;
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
          cur = null;
          setState('idle');
        }
      },
      add(tracks, at = q.length) {
        q.splice(at, 0, ...tracks);
        if (idx >= at) idx += tracks.length;
        emitQueue();
      },
      remove(i) {
        if (i < 0 || i >= q.length) return;
        q.splice(i, 1);
        if (i < idx) idx--;
        emitQueue();
      },
      move(from, to) {
        if (from < 0 || from >= q.length || to < 0 || to >= q.length) return;
        const [t] = q.splice(from, 1);
        q.splice(to, 0, t);
        if (idx === from) idx = to;
        else if (from < idx && to >= idx) idx--;
        else if (from > idx && to <= idx) idx++;
        emitQueue();
      },
      async next() {
        if (idx + 1 >= q.length) return false;
        const playing = st === 'playing';
        idx++;
        await e.load(q[idx]);
        if (playing) await e.play();
        return true;
      },
      async prev() {
        if (idx <= 0) return false;
        const playing = st === 'playing';
        idx--;
        await e.load(q[idx]);
        if (playing) await e.play();
        return true;
      },
      list: () => [...q],
      index: () => idx,
    },
    devices: async () => [{ id: 'none', label: 'No output (null engine)', kind: 'none' }],
    async setDevice(id) {
      device = id;
    },
    stages: () => [
      { id: 'null', label: `Null output (${device})`, active: true, bitPerfect: false },
    ],
    setParam() {},
    setVolume() {},
  };
  return e;
}
