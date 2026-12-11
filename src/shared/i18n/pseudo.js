/* Pseudo-locales for tests: en-XA (every letter accented, 40 % longer, in [brackets], so
   clipped or untranslated text shows at a glance) and ar-XB (right-to-left, the words
   mirrored with bidi overrides, to try the layout). Both are made from English at load. */
import { mapText } from './icu.js';

/** @typedef {import('./icu.js').Node} Node */

const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
/* letters VT323's latin-ext subset can draw, so the rack shows them, not fallback boxes */
const ACCENT = 'áƀçďéƒĝĥíĵķĺɱñóþǫŕšţúṽŵẋýžÁƁÇĎÉƑĜĤÍĴĶĹṀÑÓƤǪŔŠŢÚṼŴẊÝŽ';
const MAP = new Map([...PLAIN].map((c, i) => [c, [...ACCENT][i]]));

/** @param {string} s */
export const accent = (s) => [...s].map((c) => MAP.get(c) ?? c).join('');

/** @param {Node[]} ast */
const textLength = (ast) => {
  let n = 0;
  for (const x of ast) {
    if (typeof x === 'string') n += x.length;
    else if (x.t === 'plural' || x.t === 'select') n += textLength(x.opts.other);
    else n += 4;
  }
  return n;
};

/**
 * @param {string} lang  'en-XA' | 'ar-XB'
 * @param {Node[]} ast   the English message
 * @returns {Node[]}
 */
export function pseudoAst(lang, ast) {
  if (lang === 'ar-XB') return mapText(ast, (s) => (s.trim() ? `‮${s}‬` : s));
  const len = textLength(ast);
  if (!len) return ast;
  const pad = '~'.repeat(Math.max(1, Math.ceil(len * 0.4) - 2));
  return ['[', ...mapText(ast, accent), ` ${pad}]`];
}

export const PSEUDO = ['en-XA', 'ar-XB'];
/** @param {string} lang */
export const isPseudo = (lang) => PSEUDO.includes(lang);
