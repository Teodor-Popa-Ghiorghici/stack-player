/* Crash-safe session: queue, track, position, volume and view are written through
   settings at most every 2 s while they change, at once on queue/track changes, and
   on quit (main asks before closing). Restored on start. */
import { makeSession, sameSession, readSession } from '../../shared/shell/session.js';
import { SCHEMAS } from '../../shared/settings/schema/index.js';

const EVERY_MS = 2000;

/** @param {any} ctx @param {{getVolume: () => number, setVolume: (v: number) => void}} vol */
export function keepSession(ctx, vol) {
  const { engine, settings, bridge } = ctx;
  /** @type {import('../../shared/settings/schema/app.js').Session | null} */
  let last = null;

  const snap = () =>
    makeSession({
      tracks: engine.queue.list(),
      index: engine.queue.index(),
      position: engine.clock(),
      volume: vol.getVolume(),
      view: settings.get('app.session').view || '',
    });
  /* an empty start writes nothing until something changes */
  last = snap();

  /** @param {boolean} [now] write the file now rather than after the settings debounce */
  const save = async (now = false) => {
    const s = snap();
    if (last && sameSession(last, s)) return;
    last = s;
    settings.set('app.session', s);
    if (now) await settings.flush();
  };

  /* a timer only while playing keeps idle CPU at zero */
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;
  engine.events.on('state', (/** @type {any} */ e) => {
    if (e.state === 'playing' && !timer) timer = setInterval(() => void save(true), EVERY_MS);
    if (e.state !== 'playing' && timer) {
      clearInterval(timer);
      timer = null;
    }
    void save(true);
  });
  for (const ev of ['queue', 'track', 'seeked']) engine.events.on(ev, () => void save(true));

  /* any setting changed this run may still sit in the settings debounce; flush on
     quit only then, so a run that changed nothing never rewrites the file */
  let dirty = false;
  for (const s of SCHEMAS) settings.subscribe(s.area, () => (dirty = true));
  bridge.shell?.onFlush(async () => {
    await save().catch(() => {});
    if (dirty) await settings.flush().catch(() => {});
    bridge.shell?.flushed();
  });

  return {
    save,
    /** Puts the last session back, paused. */
    async restore() {
      if (!settings.get('app.restoreSession')) return false;
      const s = readSession(settings.get('app.session'));
      if (!s) return false;
      vol.setVolume(s.volume);
      await engine.queue.set(s.queue, s.index);
      if (s.position > 0) engine.seek(s.position);
      last = s;
      bridge.log('info', 'session restored', {
        tracks: s.queue.length,
        index: s.index,
        pos: s.position,
      });
      return true;
    },
  };
}
