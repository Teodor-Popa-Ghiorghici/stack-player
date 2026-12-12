/* The playing track's lyrics: looked up when the track changes (main reads the files), kept
   as one doc + state that every lyrics panel draws, and the offset saved shortly after the
   slider stops moving. */
import { createBus } from '../../contracts/events.js';
import { toDoc, clampOffset } from './model.js';

/** @typedef {ReturnType<typeof toDoc> & {track: any, idle: boolean}} Current */

const SAVE_AFTER_MS = 500;

/**
 * @param {{bridge: import('../bridge.js').Bridge, engine: import('../../contracts/engine.js').Engine,
 *   log: (lvl: 'debug' | 'info' | 'warn' | 'error', msg: string) => void}} o
 */
export function createLyrics(o) {
  /** @type {import('../../contracts/events.js').Bus<{changed: {why: string}}>} */
  const events = createBus();
  /** @type {Current} */
  let cur = { ...toDoc(null), track: null, idle: true };
  let seq = 0;
  /** test hook: hold the next lookups this long, so the Loading state can be seen */
  let holdMs = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let saveTimer;

  /** @param {Current} next @param {string} why */
  const set = (next, why) => {
    cur = next;
    events.emit('changed', { why });
  };

  /** @param {any} track */
  async function load(track) {
    const my = ++seq;
    flush();
    if (!track) return set({ ...toDoc(null), track: null, idle: true }, 'track');
    set({ ...toDoc(null), state: 'loading', track, idle: false }, 'track');
    if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
    /** @type {any} */
    let found = null;
    if (o.bridge.lyrics && track.path && !String(track.id).startsWith('imp-'))
      found = await o.bridge.lyrics
        .find({ path: track.path, artist: track.artist, title: track.title, duration: track.duration })
        .catch((/** @type {any} */ e) => (o.log('warn', `lyrics: ${e?.message || e}`), null));
    if (my !== seq) return;
    set({ ...toDoc(found), track, idle: false }, 'loaded');
  }

  function flush() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = undefined;
    save();
  }
  function save() {
    const { track, file, offset, state } = cur;
    if (!track?.path || !o.bridge.lyrics || state === 'none' || state === 'loading') return;
    o.bridge.lyrics
      .offset({ path: track.path, ...(file ? { file } : {}), ms: Math.round(offset * 1000) })
      .catch((e) => o.log('warn', `lyrics offset: ${e?.message || e}`));
  }

  o.engine.events.on('track', (e) => void load(e.track));
  void load(o.engine.current());

  return {
    events,
    get: () => cur,
    reload: () => load(cur.track),
    flush,
    /** @param {number} s seconds, LRC sign (positive = sooner) */
    setOffset(s) {
      if (cur.state === 'none' || cur.state === 'loading') return cur.offset;
      set({ ...cur, offset: clampOffset(s) }, 'offset');
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => ((saveTimer = undefined), save()), SAVE_AFTER_MS);
      return cur.offset;
    },
    /** @param {number} ms */
    hold(ms) {
      holdMs = ms;
    },
  };
}
