/* Fuzzy matching for the palette: the query's letters in order, anywhere in the text,
   scored so that whole words, word starts and runs beat scattered letters. Accents and
   case are ignored ("kori" finds "Kōri"). Recent items get a bonus, so they rise first;
   an item's own `boost` lets one kind (albums) win a tie against another (tracks). */

/** @param {string} s */
export const fold = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

const isWordStart = (/** @type {string} */ t, /** @type {number} */ i) =>
  i === 0 || /[\s\-_./:()[\]·,]/.test(t[i - 1]) || (/[a-z]/.test(t[i - 1]) && /[A-Z]/.test(t[i]));

/**
 * Score of `query` in `text`, or null when the letters are not all there in order.
 * Higher is better. An empty query scores 0.
 * @param {string} query @param {string} text
 */
export function score(query, text) {
  const q = fold(query).replace(/\s+/g, ' ').trim();
  if (!q) return 0;
  const raw = text.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const t = raw.toLowerCase();
  const sub = t.indexOf(q);
  if (sub >= 0)
    return (
      100 + q.length * 4 + (isWordStart(raw, sub) ? 40 : 0) - Math.min(sub, 30) - t.length / 100
    );
  /* every word of the query as its own substring, in any order ("night amber") */
  const words = q.split(' ');
  if (words.length > 1 && words.every((w) => t.includes(w)))
    return (
      60 +
      q.length * 3 +
      words.filter((w) => isWordStart(raw, t.indexOf(w))).length * 10 -
      t.length / 100
    );
  let s = 0,
    ti = 0,
    run = 0;
  for (const ch of q) {
    if (ch === ' ') {
      run = 0;
      continue;
    }
    const at = t.indexOf(ch, ti);
    if (at < 0) return null;
    run = at === ti ? run + 1 : 0;
    s += 1 + run * 3 + (isWordStart(raw, at) ? 6 : 0) - Math.min(at - ti, 8) * 0.25;
    ti = at + 1;
  }
  return s - t.length / 100;
}

/**
 * @template {{key: string, text: string, boost?: number}} T
 * @param {T[]} items
 * @param {string} query
 * @param {{recent?: string[], limit?: number}} [o]
 * @returns {T[]}  matching items, best first; with no query, recent first then as given
 */
export function rank(items, query, o = {}) {
  const recent = o.recent || [];
  const bonus = (/** @type {string} */ k) => {
    const i = recent.indexOf(k);
    return i < 0 ? 0 : 30 - Math.min(i, 20);
  };
  const scored = [];
  for (let i = 0; i < items.length; i++) {
    const s = score(query, items[i].text);
    if (s == null) continue;
    scored.push({ it: items[i], s: s + bonus(items[i].key) + (items[i].boost || 0), i });
  }
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  const out = scored.map((x) => x.it);
  return o.limit ? out.slice(0, o.limit) : out;
}

/** The recent list with `key` moved to the front. @param {string[]} list @param {string} key */
export function pushRecent(list, key, max = 20) {
  return [key, ...list.filter((k) => k !== key)].slice(0, max);
}
