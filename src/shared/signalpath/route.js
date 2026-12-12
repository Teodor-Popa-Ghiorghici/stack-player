/* Which way the sound goes (B20): through Web Audio (Shared), or straight to the device
   (Exclusive, Bit-perfect). Pure.

   Native output carries no DSP. Level controls (volume, trim, ReplayGain, headroom, the
   limiter) are simply held at unity there: that is what bit-perfect means. Anything that
   shapes the sound and is switched on (EQ, profiles, crossfeed, tone, width, room, speed)
   cannot be honoured without Web Audio, so playback goes through Shared and the signal
   path names the stage. */

/** @typedef {import('../../contracts/engine.js').Stage} Stage */
/** @typedef {'shared' | 'exclusive' | 'bitperfect'} OutputMode */

/** Stages that only set the level: held at unity on the native path. */
export const LEVEL = new Set(['volume', 'replaygain', 'headroom', 'limiter', 'peq-preamp']);
/* the path itself (file, decoder, conversions, the output): not switched on by the listener */
const PATH = new Set(['file', 'decode', 'downmix', 'resample', 'os-resample', 'out']);

/**
 * The chain's "trim, bass, loudness, width, balance" row is always listed as active; it
 * shapes the sound only when one of those is away from neutral (trim is a level).
 * @param {{bal: number, width: number, mono: boolean, bassBoost: boolean, loud: boolean, texture: string}} P
 */
export const ampNeutral = (P) => P.bal === 0 && P.width === 1 && !P.mono && !P.bassBoost && !P.loud && P.texture === 'off';

/**
 * The stages that keep playback off the native path.
 * @param {Stage[]} stages  the Shared path's stages (engine.stages() in Web Audio)
 * @param {Parameters<typeof ampNeutral>[0]} P
 * @returns {Stage[]}
 */
export function blockers(stages, P) {
  return stages.filter((s) => s.active && !s.bitPerfect && !LEVEL.has(s.id) && !PATH.has(s.id) && !(s.id === 'amp' && ampNeutral(P)));
}

/**
 * @param {{mode: OutputMode, available: boolean, blockers: Stage[], fallen: string | null}} o
 *   fallen: why native output gave up (busy, lost, refused format) until the mode is chosen again
 * @returns {{native: boolean, why: string | null}}  why: the reason it is not native, as a key
 */
export function decide(o) {
  if (o.mode === 'shared') return { native: false, why: null };
  if (!o.available) return { native: false, why: 'missing' };
  if (o.fallen) return { native: false, why: o.fallen };
  if (o.blockers.length) return { native: false, why: 'dsp' };
  return { native: true, why: null };
}
