/* Search folding: "Beyoncé" finds "beyonce", "ＡＢＣ" finds "abc", katakana finds hiragana.
   Japanese voicing marks and Hangul syllables survive: stripping them would make
   unrelated words collide, and IME input already produces the composed forms. */

const KEEP_MARKS = /[゙゚]/;
const EXTRA = /** @type {Record<string, string>} */ ({ ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ł: 'l', ı: 'i', þ: 'th' });

/** @param {string} s @returns {string} */
export function fold(s) {
  if (!s) return '';
  let out = '';
  for (const ch of s.normalize('NFKC').normalize('NFD')) {
    const c = ch.codePointAt(0) || 0;
    if (/\p{M}/u.test(ch) && !KEEP_MARKS.test(ch)) continue;
    /* katakana -> hiragana */
    out += c >= 0x30a1 && c <= 0x30f6 ? String.fromCodePoint(c - 0x60) : ch;
  }
  out = out.normalize('NFC').toLowerCase();
  return out.replace(/[ßæœøđłıþ]/g, (m) => EXTRA[m]).replace(/\s+/g, ' ').trim();
}

/** Words of a query, folded. @param {string} q */
export const queryWords = (q) => fold(q).split(/[\s,;/]+/).filter(Boolean);

/** Sort key: folded, leading "The "/"A " moved off, digits zero-padded. @param {string} s */
export function sortKey(s) {
  return fold(s)
    .replace(/^(the|a|an) (.+)$/, '$2')
    .replace(/\d+/g, (d) => d.padStart(8, '0'));
}
