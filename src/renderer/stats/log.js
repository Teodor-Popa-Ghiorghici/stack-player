/* B16: the local listening log and resume points. Watches the engine through its
   contract: a play is logged once it counts (src/shared/playlists/timers.js), its real
   length is written when the track is left, and long tracks remember where they were.
   Ticks once a second only while something plays. Nothing leaves the computer. */
import { listenStart, listenStep, listenEnd, resumeAt } from '../../shared/playlists/timers.js';

/** @typedef {import('../playlists/api.js').PlaylistApi} PlaylistApi */

/**
 * @param {{engine: import('../../contracts/engine.js').Engine & Record<string, any>,
 *   settings: import('../../contracts/settings.js').Settings, api: () => PlaylistApi | null,
 *   log: (lvl: 'warn', msg: string, data?: Record<string, unknown>) => void}} o
 */
export function createListeningLog(o) {
  const { engine } = o;
  let L = listenStart();
  /** the logged play of the current track: its id in the log, and how long it ran */
  let play = { id: 0, heardAt: 0 };
  /** @type {ReturnType<typeof setInterval> | null} */
  let tick = null;
  let lastSave = 0;
  /** @type {string | null} a long track waiting to be put back where it was left */
  let resumeFor = null;

  const long = (/** @type {{duration: number} | null} */ t) => !!t && t.duration >= Number(o.settings.get('playlists.resumeMinutes')) * 60;
  const dur = () => Number(engine.duration?.() || engine.current()?.duration || 0);
  /** @param {Promise<unknown> | undefined} p */
  const quiet = (p) => p?.catch((e) => o.log('warn', 'listening log', { err: String(e?.message || e) }));

  /** Writes how long the last play ran and where a long track was left. */
  function settle() {
    const api = o.api();
    if (!api || !L.id) return;
    if (play.id) quiet(api.logPlayMs(play.id, L.heard * 1000));
    play = { id: 0, heardAt: 0 };
  }
  function savePos(force = false) {
    const cur = engine.current();
    const api = o.api();
    if (!api || !cur || !long(cur) || resumeFor === cur.id) return;
    if (!force && Date.now() - lastSave < 5000) return;
    lastSave = Date.now();
    const pos = engine.clock();
    /* near the end counts as finished: start over next time */
    quiet(api.resumeSet(cur.id, pos > dur() - 30 ? null : pos));
  }
  /** the length of the track the log is following, for the moment it is left */
  let following = 0;
  /** @param {{state: import('../../shared/playlists/timers.js').Listen, log: {id: string, ms: number} | null}} r */
  function apply(r) {
    const api = o.api();
    L = r.state;
    if (api && r.log && o.settings.get('playlists.log')) {
      const at = L.heard;
      const tid = r.log.id;
      /* the answer may come after the track changed: it then belongs to no current play */
      void api.logPlay(tid, r.log.ms).then((id) => void (L.id === tid && (play = { id, heardAt: at })), (e) => o.log('warn', 'listening log', { err: String(e?.message || e) }));
    }
  }
  function step() {
    const cur = engine.current();
    if (!cur || !o.api()) return;
    following = dur();
    apply(listenStep(L, { id: cur.id, pos: engine.clock(), dur: following, playing: engine.state() === 'playing' }));
    savePos();
  }
  function arm() {
    const on = engine.state() === 'playing';
    if (on && !tick) tick = setInterval(step, 1000);
    if (!on && tick) {
      clearInterval(tick);
      tick = null;
    }
  }

  const offs = [
    engine.events.on('track', (e) => {
      apply(listenEnd(L, following));
      settle();
      L = listenStart();
      following = Number(e.track?.duration || 0);
      resumeFor = e.track && long(e.track) ? e.track.id : null;
    }),
    engine.events.on('state', (e) => {
      if (e.state === 'paused') (step(), savePos(true));
      /* at its end the engine's clock is already back at 0: the track played out */
      if (e.state === 'ended') (apply(listenEnd(L, following || dur())), settle());
      /* a long track, once loaded, goes back to where it was left */
      const cur = engine.current();
      if (resumeFor && cur?.id === resumeFor && (e.state === 'paused' || e.state === 'playing')) {
        const id = resumeFor;
        resumeFor = null;
        void o.api()?.resumeGet(id).then((p) => {
          const at = resumeAt(p, dur());
          if (at != null && engine.current()?.id === id) engine.seek(at), (L = { ...L, last: at });
        });
      }
      arm();
    }),
  ];
  return {
    state: () => ({ ...L, play: play.id, ticking: !!tick }),
    destroy: () => (offs.forEach((f) => f()), tick && clearInterval(tick)),
  };
}
