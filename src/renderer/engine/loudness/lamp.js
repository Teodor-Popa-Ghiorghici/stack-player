/* The clip and limiting lamps (pure): the limiter worklet reports each burst of gain
   reduction and every sample that reached full scale after it; a lamp stays lit long
   enough to be seen. `clips` counts reports since the last reset, so a test can say
   "never lit" without watching every frame. */

export const HOLD_MS = 1500;
/* below this a limiter is only shaving inter-sample overs: not worth a lamp */
export const LIMIT_LAMP_DB = 0.5;

export function createLamps() {
  let clipAt = -Infinity;
  let limitAt = -Infinity;
  let reduction = 0;
  let maxReduction = 0;
  let clips = 0;
  let peak = 0;
  return {
    /** @param {{red: number, clip: number, peak: number}} m @param {number} now ms */
    report(m, now) {
      if (m.clip > 0) {
        clipAt = now;
        clips += m.clip;
      }
      if (m.red >= LIMIT_LAMP_DB) limitAt = now;
      reduction = m.red;
      maxReduction = Math.max(maxReduction, m.red);
      peak = Math.max(peak, m.peak);
    },
    /** @param {number} now ms */
    state(now) {
      return {
        clip: now - clipAt < HOLD_MS,
        limiting: now - limitAt < HOLD_MS,
        reduction: now - limitAt < HOLD_MS ? reduction : 0,
        clips,
        maxReduction,
        peak,
      };
    },
    reset() {
      clipAt = limitAt = -Infinity;
      reduction = maxReduction = clips = peak = 0;
    },
  };
}
