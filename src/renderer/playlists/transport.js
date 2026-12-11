/* B16: shuffle modes, the sleep timer and "stop after current" over the engine contract,
   so they work the same on the legacy engine and on B09's. Shuffle reorders the queue
   (src/shared/playlists/shuffle.js); the timers ask src/shared/playlists/timers.js what to
   do and only apply it. A timer ticks only while one is set (idle CPU). */
import { reshuffle } from '../../shared/playlists/shuffle.js';
import { decide } from '../../shared/playlists/timers.js';

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {import('../../shared/playlists/shuffle.js').ShuffleMode} ShuffleMode */
/** @typedef {import('../../shared/playlists/timers.js').Timer} Timer */

/**
 * @param {{engine: import('../../contracts/engine.js').Engine & Record<string, any>,
 *   settings: import('../../contracts/settings.js').Settings, onStop: (why: 'sleep' | 'after') => void}} o
 */
export function createTransport(o) {
  const { engine } = o;
  const mode = () => /** @type {ShuffleMode} */ (o.settings.get('playlists.shuffle'));
  /** the queue's order before shuffling, so turning shuffle off puts what is left back */
  /** @type {string[]} */
  let original = [];
  const set = engine.queue.set;
  /* every new queue (play an album, shuffle all, a restored session) follows the mode:
     what is before the starting track stays, the rest is reordered */
  engine.queue.set = async (tracks, start = 0) => {
    original = tracks.map((x) => x.id);
    const m = mode();
    return set(m === 'off' ? tracks : reshuffle(tracks, Math.max(0, Math.min(start, tracks.length - 1)), m), start);
  };

  /** Puts a new order on what comes after the current track, without touching it. @param {Track[]} next */
  function replaceUpcoming(next) {
    const i = engine.queue.index();
    for (let k = engine.queue.list().length - 1; k > i; k--) engine.queue.remove(k);
    if (next.length) engine.queue.add(next);
  }

  /** @param {ShuffleMode} m */
  function setShuffle(m) {
    o.settings.set('playlists.shuffle', m);
    const q = engine.queue.list();
    const i = engine.queue.index();
    if (q.length - i < 3) return;
    if (m === 'off') {
      const at = new Map(original.map((id, k) => [id, k]));
      replaceUpcoming(q.slice(i + 1).sort((a, b) => (at.get(a.id) ?? 1e9) - (at.get(b.id) ?? 1e9)));
    } else {
      if (!original.length) original = q.map((x) => x.id);
      replaceUpcoming(reshuffle(q, i, m).slice(i + 1));
    }
  }

  /* ---- timers ---- */
  /** @type {{sleep: Timer | null, after: Timer | null, base: number, faded: boolean}} */
  const T = { sleep: null, after: null, base: 1, faded: false };
  /** @type {ReturnType<typeof setInterval> | null} */
  let tick = null;
  const volume = () => Number(engine.params?.().vol ?? 1);
  const albumOf = (/** @type {Track | null | undefined} */ t) => (t ? t.albumId || `${t.albumArtist || t.artist}\u0000${t.album}` : null);
  function arm() {
    if ((T.sleep || T.after) && !tick) tick = setInterval(step, 250);
    if (!T.sleep && !T.after && tick) {
      clearInterval(tick);
      tick = null;
    }
  }
  function unfade() {
    if (T.faded) engine.setVolume(T.base);
    T.faded = false;
  }
  /** @param {'sleep' | 'after'} why */
  async function stop(why) {
    const was = T[why];
    T[why] = null;
    arm();
    engine.pause();
    unfade();
    /* the next track waits, loaded and paused, for the next Play */
    if (why === 'after' || was?.kind === 'album') await engine.queue.next();
    o.onStop(why);
  }
  function step() {
    const cur = engine.current();
    if (engine.state() !== 'playing' || !cur) return;
    const q = engine.queue.list();
    const i = engine.queue.index();
    const pos = engine.clock();
    const dur = Number(engine.duration?.() || cur.duration || 0);
    const m = { now: Date.now(), pos, dur, id: cur.id, album: albumOf(cur), nextAlbum: i + 1 < q.length ? albumOf(q[i + 1]) : null, playing: true };
    if (T.after && decide(T.after, m, 0).act === 'stop') return void stop('after');
    if (!T.sleep) return;
    const d = decide(T.sleep, m, Number(o.settings.get('playlists.sleepFade')) || 0);
    if (d.act === 'stop') return void stop('sleep');
    if (d.act === 'fade') {
      if (!T.faded) T.base = volume();
      T.faded = true;
      engine.setVolume(T.base * d.gain);
    }
  }

  return {
    setShuffle,
    mode,
    /** @param {number | 'album' | null} what minutes, the end of this album, or off */
    sleep(what) {
      unfade();
      const cur = engine.current();
      T.sleep = what == null ? null : what === 'album' ? (cur ? { kind: 'album', album: /** @type {string} */ (albumOf(cur)) } : null)
        : { kind: 'minutes', until: Date.now() + Math.max(1, what) * 60000 };
      arm();
      return T.sleep;
    },
    /** @param {boolean} on */
    stopAfter(on) {
      const cur = engine.current();
      T.after = on && cur ? { kind: 'track', id: cur.id } : null;
      arm();
      return !!T.after;
    },
    state: () => ({ sleep: T.sleep, after: !!T.after, shuffle: mode(), ticking: !!tick }),
    destroy() {
      engine.queue.set = set;
      T.sleep = T.after = null;
      arm();
    },
  };
}
