/* The languages the app ships, by their own names, and what each one needs from the
   layout. A language is listed once locales/<code>/ holds all of English's namespaces. */

/** @typedef {{code: string, name: string, dir: 'ltr' | 'rtl', pseudo?: boolean}} Language */

/** @type {Language[]} */
export const LANGUAGES = [
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'ro', name: 'Română', dir: 'ltr' },
  { code: 'en-XA', name: '[Ƥšéúďó Éñĝĺíšĥ]', dir: 'ltr', pseudo: true },
  { code: 'ar-XB', name: '‮Pseudo RTL‬', dir: 'rtl', pseudo: true },
];

const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'yi', 'dv', 'ckb', 'sd', 'ug']);

/** @param {string} lang @returns {'ltr' | 'rtl'} */
export function dirOf(lang) {
  if (lang === 'ar-XB') return 'rtl';
  if (lang === 'en-XA') return 'ltr';
  return RTL.has(lang.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr';
}

/**
 * The language to show for a wanted one: itself if shipped, else its base ('ro-RO' ->
 * 'ro'), else English. Pseudo-locales only when asked for (tests, translators).
 * @param {string} want
 * @param {{pseudo?: boolean}} [o]
 */
export function pickLanguage(want, o = {}) {
  const ok = (/** @type {string} */ c) => LANGUAGES.some((l) => l.code === c && (o.pseudo || !l.pseudo));
  if (ok(want)) return want;
  const base = String(want || '').split('-')[0].toLowerCase();
  return ok(base) ? base : 'en';
}

/** @param {{pseudo?: boolean}} [o] */
export const listLanguages = (o = {}) => LANGUAGES.filter((l) => o.pseudo || !l.pseudo);
