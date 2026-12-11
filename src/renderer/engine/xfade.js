/* How two tracks join (pure). The worklet mirrors gainAt(); this file has the tests. */
import { albumInOrder } from '../../shared/queue/queue.js';

/** @typedef {import('../../contracts/library.js').Track} Track */
/** @typedef {'fixed' | 'smart'} XfadeMode */

/**
 * @param {{fade: boolean, mode: XfadeMode, a: Track | null, b: Track | null}} o
 * @returns {{xfade: boolean, smart: boolean}}
 */
export function joinPlan(o) {
  if (!o.fade || !o.a || !o.b || o.a === o.b || albumInOrder(o.a, o.b)) return { xfade: false, smart: false };
  return { xfade: true, smart: o.mode === 'smart' };
}

/** Equal-power gains t (0..1) into a crossfade: [outgoing, incoming]. @param {number} t */
export const gainAt = (t) => [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)];

/** Seconds, clamped to what the setting allows. @param {number} s */
export const clampSeconds = (s) => Math.max(0.5, Math.min(12, Number(s) || 0));
