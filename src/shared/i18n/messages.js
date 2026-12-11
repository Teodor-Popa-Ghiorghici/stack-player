/* Compiled messages, cached per language: t() runs every frame on the rack face, so a
   message is parsed once. A message that does not parse is shown as written and
   reported, never thrown into the UI. */
import { parse, format } from './icu.js';
import { pseudoAst, isPseudo } from './pseudo.js';

/** @typedef {import('./icu.js').Node} Node */
/** @typedef {import('./icu.js').Params} Params */

/**
 * @param {{onError?: (msg: string, err: unknown) => void}} [o]
 */
export function createMessages(o = {}) {
  /** @type {Map<string, Node[]>} */
  const cache = new Map();
  /** @param {string} lang @param {string} src @returns {Node[]} */
  function compile(lang, src) {
    const k = `${lang}\u0000${src}`;
    let ast = cache.get(k);
    if (!ast) {
      try {
        ast = parse(src);
      } catch (e) {
        o.onError?.(src, e);
        ast = [src];
      }
      if (isPseudo(lang)) ast = pseudoAst(lang, ast);
      if (cache.size > 5000) cache.clear();
      cache.set(k, ast);
    }
    return ast;
  }
  return {
    compile,
    /** @param {string} lang @param {string} src @param {Params} [params] */
    format: (lang, src, params = {}) => format(compile(lang, src), params, lang),
  };
}

/**
 * The old entry shape {one, other, ...} (B00) as an ICU message over `count`.
 * @param {Record<string, string>} forms
 */
export function formsToIcu(forms) {
  const opts = Object.entries(forms)
    .map(([k, v]) => `${/^\d+$/.test(k) ? `=${k}` : k} {${v}}`)
    .join(' ');
  return `{count, plural, ${opts}}`;
}
