/* Parametric EQ (B17): what the engine asks (the stage before the chain, the signal-path
   entries) and what the app wires (settings, profile switching by device, album and genre,
   commands). README.md beside this file has the whole picture. */
import { createBus } from '../../../contracts/events.js';
import { plan, cleanProfile, profilePreampDb } from './model.js';
import { pickProfile } from './pick.js';
import { createEqStage } from './stage.js';

/** @typedef {import('../../../contracts/engine.js').Stage} Stage */
/** @typedef {import('../chain/chain.js').ChainParams} ChainParams */
/** @typedef {import('./model.js').Profile} Profile */

/**
 * @param {{settings: import('../../../contracts/settings.js').Settings, t?: (k: string, p?: Record<string, unknown>) => string}} o
 */
export function createEq(o) {
  const s = o.settings;
  const t = (/** @type {string} */ k, /** @type {Record<string, unknown>} */ p = {}) => (o.t ? o.t(`eq:${k}`, p) : k);
  /** @type {import('../../../contracts/events.js').Bus<{changed: {why: string}}>} */
  const events = createBus();
  const now = { device: '', track: /** @type {import('../../../contracts/library.js').Track | null} */ (null), compare: false };
  /** @type {ChainParams | null} */
  let P = null;
  let rate = 48000;
  /** @type {Awaited<ReturnType<typeof createEqStage>> | null} */
  let stage = null;

  const cfg = () => ({
    profile: String(s.get('eq.profile') || ''),
    profiles: /** @type {Record<string, any>} */ (s.get('eq.profiles') || {}),
    devices: s.get('eq.devices') || {},
    albums: s.get('eq.albums') || {},
    genres: s.get('eq.genres') || {},
  });
  /** The profile that plays now, and why. */
  function active() {
    const c = cfg();
    const pick = pickProfile(c, now);
    /** @type {Profile | null} */
    const profile = pick.id && c.profiles[pick.id] ? cleanProfile(c.profiles[pick.id]) : null;
    return { ...pick, profile };
  }
  /** @param {ChainParams} p @param {number} sr */
  function planFor(p, sr) {
    return plan({
      profile: active().profile,
      on: !!s.get('eq.on'),
      knobs: p.eq,
      knobsOn: p.eqOn,
      compare: now.compare || p.ab,
      levelMatch: !!s.get('eq.levelMatch'),
      crossfeed: Number(s.get('eq.crossfeed')) || 0,
      swap: !!s.get('eq.swap'),
      invert: /** @type {any} */ (s.get('eq.invert')),
      sampleRate: sr,
    });
  }
  const changed = (/** @type {string} */ why) => (stage?.sync(), events.emit('changed', { why }));

  return {
    events,
    /** The engine's output asks for the stage at its chain's input. @param {AudioContext} ctx @param {any} chain */
    async stage(ctx, chain) {
      rate = ctx.sampleRate;
      stage = await createEqStage(ctx, chain, {
        plan: planFor,
        onApply: (p) => {
          const first = !P;
          P = p;
          if (!first) events.emit('changed', { why: 'params' });
        },
      });
      return stage;
    },
    /** Settings, the device or the track changed. @param {string} [why] */
    sync: (why = 'settings') => changed(why),
    /** @param {string} id */
    setDevice: (id) => ((now.device = id || ''), changed('device')),
    /** @param {any} track */
    setTrack: (track) => ((now.track = track || null), changed('track')),
    /** @param {boolean} on */
    setCompare: (on) => ((now.compare = !!on), changed('compare')),
    comparing: () => now.compare || !!P?.ab,
    active,
    sampleRate: () => rate,
    track: () => now.track,
    device: () => now.device,
    /** The face's knob gains as the engine has them. */
    knobs: () => (P ? [...P.eq] : []),
    knobsOn: () => !!P?.eqOn,
    /** What the worklet runs now (tests, the editor's readout). */
    plan: () => planFor(P || /** @type {any} */ ({ eq: [], eqOn: false, ab: false }), rate),
    /**
     * Signal-path entries, between the headroom and the tone controls.
     * @returns {Stage[]}
     */
    stages() {
      const a = active();
      const p = this.plan();
      const cmp = now.compare || !!P?.ab;
      const on = !!s.get('eq.on') && !!a.profile;
      const name = a.profile ? a.profile.name || a.id : t('profile.flat');
      const pre = a.profile && on ? profilePreampDb(a.profile, rate) : 0;
      const inv = /** @type {string} */ (s.get('eq.invert'));
      const cf = Number(s.get('eq.crossfeed')) || 0;
      /** @param {string} id @param {string} key @param {boolean} act @param {string} [detail] @returns {Stage} */
      const row = (id, key, act, detail) => ({ id, label: t(`stage.${key}`), active: act, bitPerfect: !act, ...(detail ? { detail } : {}) });
      return [
        row('peq', 'peq', on && p.profileBands > 0 && !cmp, t('stage.peqDetail', { name, bands: p.profileBands, why: t(`why.${a.why}`) })),
        row('peq-preamp', 'preamp', on && pre !== 0 && !cmp, `${pre.toFixed(2)} dB`),
        row('eq', 'knobs', p.knobBands > 0 && !cmp, t('stage.knobsDetail', { bands: p.knobBands })),
        row('compare', 'compare', cmp, cmp ? `${(s.get('eq.levelMatch') ? Math.min(0, p.matchDb) : 0).toFixed(2)} dB` : ''),
        row('crossfeed', 'crossfeed', cf > 0, cf ? String(cf) : ''),
        row('swap', 'swap', !!s.get('eq.swap')),
        row('polarity', 'polarity', inv !== 'none', inv !== 'none' ? t(`invert.${inv}`) : ''),
      ];
    },
  };
}

/** @typedef {ReturnType<typeof createEq>} Eq */
