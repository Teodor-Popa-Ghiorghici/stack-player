/* Loudness and clipping (B12): what the engine asks (a track's gain, the stage to put in
   the graph, the signal-path entries) and what the app wires (settings, commands, the
   background loudness scan). README.md beside this file has the whole picture. */
import { decideGain, gainDetail } from './decide.js';
import { createStage } from './stage.js';
import { createLamps } from './lamp.js';
import { registerLoudnessCommands } from './commands.js';

/** @typedef {import('../../../contracts/library.js').Track} Track */

/* the background scan starts this long after the last library change */
const SETTLE_MS = 10000;
/** @typedef {import('../../../contracts/engine.js').Stage} Stage */

/** @param {{settings: import('../../../contracts/settings.js').Settings}} o */
export function createLoudness(o) {
  const s = o.settings;
  const cfg = () => ({
    mode: /** @type {any} */ (s.get('loudness.mode')),
    preamp: Number(s.get('loudness.preamp')) || 0,
    untagged: Number(s.get('loudness.untagged')) || 0,
    preventClipping: !!s.get('loudness.preventClipping'),
  });
  const lamps = createLamps();
  /** @type {Awaited<ReturnType<typeof createStage>> | null} */
  let stage = null;
  return {
    /** The engine's output asks for the stage around its chain. @param {AudioContext} ctx @param {any} chain */
    async stage(ctx, chain) {
      stage?.close();
      stage = await createStage(ctx, chain, {
        headroom: () => !!s.get('loudness.headroom'),
        limiter: () => !!s.get('loudness.limiter'),
        onMeter: (m) => lamps.report(m, performance.now()),
      });
      return stage;
    },
    /** @param {Track} t @param {Track[]} queue @param {number} index */
    gain: (t, queue, index) => decideGain(t, queue, index, cfg()).gain,
    /** Settings changed: headroom and limiter follow at once. */
    sync: () => stage?.sync(),
    /**
     * Signal-path entries: before the tone controls (ReplayGain, headroom), after the volume (limiter).
     * @param {Track | null} t @param {Track[]} queue @param {number} index
     * @returns {{pre: Stage[], post: Stage[]}}
     */
    stages(t, queue, index) {
      const d = decideGain(t, queue, index, cfg());
      const hr = stage?.headroomDb() || 0;
      const lim = !!s.get('loudness.limiter');
      return {
        pre: [
          { id: 'replaygain', label: `ReplayGain (${s.get('loudness.mode')})`, active: d.db !== 0, bitPerfect: d.db === 0, detail: gainDetail(d) },
          { id: 'headroom', label: 'Automatic headroom', active: hr > 0, bitPerfect: hr === 0, detail: `-${hr.toFixed(2)} dB` },
        ],
        post: [{ id: 'limiter', label: 'True-peak limiter, -1 dBTP', active: lim, bitPerfect: false, detail: lim ? `${stage?.latency() || 0} frames look-ahead` : 'off' }],
      };
    },
    /** The meters' lamps: clip (a sample reached full scale) and limiting. */
    meter: () => lamps.state(performance.now()),
    resetMeter: () => lamps.reset(),
    /** frames the limiter delays the sound */
    latency: () => stage?.latency() || 0,
  };
}

/**
 * Wires loudness into the app: the engine's hook, settings, commands, the background scan.
 * Call before the engine opens its output (app.js does, at module load).
 * @param {{commands: import('../../../contracts/commands.js').Commands, settings: import('../../../contracts/settings.js').Settings,
 *   i18n: import('../../../contracts/i18n.js').I18n, engine: any, bridge: any, ready: Promise<unknown>,
 *   say: (key: string, p?: Record<string, unknown>) => void}} o
 */
export function mountLoudness(o) {
  const L = createLoudness({ settings: o.settings });
  o.engine.setLoudness(L);
  const lib = o.bridge.library;
  const regain = () => (L.sync(), o.engine.regain());
  o.settings.subscribe('loudness', (k) => k !== 'loudness.scan' && regain());
  /* auto mode depends on the neighbours in the queue */
  o.engine.events.on('queue', () => o.engine.regain());

  /** Tracks queued before their scan finished get the measured gain now. */
  async function refreshQueue() {
    for (const t of o.engine.queue.list()) {
      if (t.gain || !/^\d+$/.test(String(t.id))) continue;
      const fresh = await lib.call('track', t.id).catch(() => null);
      if (fresh?.gain) t.gain = fresh.gain;
    }
    o.engine.regain();
  }
  const scan = async () => {
    if (!lib || !o.settings.get('loudness.scan')) return null;
    const r = await lib.call('r128Scan').catch(() => null);
    if (r?.done) await refreshQueue();
    return r;
  };
  /* a library scan that changed files: measure what is new, once things settle (the app
     has just started, or a folder was just added and is being browsed) */
  /** @type {ReturnType<typeof setTimeout> | null} */
  let later = null;
  const scanSoon = () => {
    if (later) clearTimeout(later);
    later = setTimeout(() => ((later = null), void scan()), SETTLE_MS);
  };
  lib?.on((/** @type {string} */ event, /** @type {any} */ data) => {
    if (event === 'changed' && (data?.added || data?.updated)) scanSoon();
  });
  o.ready.then(() => o.i18n.load(['loudness'])).then(() => {
    registerLoudnessCommands({ ...o, refresh: refreshQueue, lib });
    scanSoon();
  }).catch((e) => o.bridge.log?.('error', `loudness: ${e?.stack || e}`));
  return L;
}
