/* Goniometer / vectorscope (B26): each L/R sample pair drawn as a point rotated 45 degrees,
   so mono stands upright (M = (L+R)/√2 up), wide stereo spreads sideways (S = (L-R)/√2) and
   out-of-phase lies flat. Also the correlation (-1 out of phase, 0 wide, +1 mono). */

/** @param {number} l @param {number} r @returns {[number, number]} x (side), y (mid) */
export const gonioPoint = (l, r) => [(l - r) * Math.SQRT1_2, (l + r) * Math.SQRT1_2];

/** @param {ArrayLike<number>} L @param {ArrayLike<number>} R */
export function correlation(L, R) {
  let lr = 0, ll = 0, rr = 0; // prettier-ignore
  for (let i = 0; i < L.length; i++) {
    lr += L[i] * R[i];
    ll += L[i] * L[i];
    rr += R[i] * R[i];
  }
  return ll > 0 && rr > 0 ? lr / Math.sqrt(ll * rr) : 0;
}
