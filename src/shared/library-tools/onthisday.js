/* On this day (B26): albums first played a year ago today (or N years ago), from the local
   listening log. Days are the listener's local calendar days. */

/**
 * The [from, to) span in ms of the same calendar day `years` ago.
 * 29 February falls back to 28 February in a year without one.
 * @param {number} now ms @param {number} [years]
 */
export function dayAgo(now, years = 1) {
  const d = new Date(now);
  const y = d.getFullYear() - years, m = d.getMonth(); // prettier-ignore
  const last = new Date(y, m + 1, 0).getDate();
  const from = new Date(y, m, Math.min(d.getDate(), last));
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
  return { from: from.getTime(), to: to.getTime() };
}

/**
 * Albums whose first play falls on that day, newest first play first.
 * @param {{album: string, first: number}[]} firsts each album's first play (ms)
 * @param {number} now @param {number} [years]
 */
export function onThisDay(firsts, now, years = 1) {
  const { from, to } = dayAgo(now, years);
  return firsts.filter((f) => f.first >= from && f.first < to).sort((a, b) => b.first - a.first);
}
