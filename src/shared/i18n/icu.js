/* ICU MessageFormat, the part a music player needs: {arg}, {n, number[, style]},
   {s, duration}, {n, plural|selectordinal, [offset:k] =N {..} one {..} other {..}} with #,
   {x, select, a {..} other {..}}. Quoting follows ICU's default (DOUBLE_OPTIONAL): an
   apostrophe only quotes when it is followed by {, }, # (inside a plural) or another one,
   so "don't" needs no escaping. Pure: plural rules and number formatting come from Intl. */

/**
 * @typedef {string
 *   | {t: 'arg', name: string}
 *   | {t: 'num', name: string, style: string}
 *   | {t: 'dur', name: string}
 *   | {t: 'hash'}
 *   | {t: 'plural', name: string, ord: boolean, offset: number, opts: Record<string, Node[]>}
 *   | {t: 'select', name: string, opts: Record<string, Node[]>}} Node
 */

/**
 * @param {string} src
 * @returns {Node[]}
 */
export function parse(src) {
  let i = 0;
  /** @param {string} msg */
  const fail = (msg) => {
    throw new SyntaxError(`${msg} at ${i} in "${src}"`);
  };
  const ws = () => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };
  const word = () => {
    ws();
    const m = /^[^\s{},]+/.exec(src.slice(i));
    if (!m) fail('expected a name');
    i += /** @type {RegExpExecArray} */ (m)[0].length;
    ws();
    return /** @type {RegExpExecArray} */ (m)[0];
  };

  /** @param {boolean} inPlural @param {boolean} nested @returns {Node[]} */
  function message(inPlural, nested) {
    /** @type {Node[]} */
    const out = [];
    let text = '';
    const flush = () => {
      if (text) out.push(text);
      text = '';
    };
    while (i < src.length) {
      const c = src[i];
      if (c === "'") {
        const n = src[i + 1];
        if (n === "'") {
          text += "'";
          i += 2;
        } else if (n === '{' || n === '}' || (inPlural && n === '#')) {
          const end = src.indexOf("'", i + 1);
          text += (end < 0 ? src.slice(i + 1) : src.slice(i + 1, end)).replace(/''/g, "'");
          i = end < 0 ? src.length : end + 1;
        } else {
          text += c;
          i++;
        }
      } else if (c === '{') {
        flush();
        i++;
        out.push(argument());
      } else if (c === '}') {
        if (!nested) fail('unmatched }');
        break;
      } else if (c === '#' && inPlural) {
        flush();
        out.push({ t: 'hash' });
        i++;
      } else {
        text += c;
        i++;
      }
    }
    flush();
    return out;
  }

  /** @returns {Node} */
  function argument() {
    const name = word();
    if (src[i] === '}') {
      i++;
      return { t: 'arg', name };
    }
    if (src[i] !== ',') fail('expected , or }');
    i++;
    const type = word();
    if (type === 'number' || type === 'duration') {
      let style = '';
      if (src[i] === ',') {
        i++;
        style = word();
      }
      if (src[i] !== '}') fail('expected }');
      i++;
      return type === 'number' ? { t: 'num', name, style } : { t: 'dur', name };
    }
    if (type !== 'plural' && type !== 'select' && type !== 'selectordinal') fail(`unknown type ${type}`);
    if (src[i] !== ',') fail('expected ,');
    i++;
    ws();
    let offset = 0;
    const om = /^offset:\s*(\d+)/.exec(src.slice(i));
    if (om && type !== 'select') {
      offset = Number(om[1]);
      i += om[0].length;
    }
    /** @type {Record<string, Node[]>} */
    const opts = {};
    for (;;) {
      ws();
      if (src[i] === '}') {
        i++;
        break;
      }
      const key = word();
      if (src[i] !== '{') fail(`expected { after ${key}`);
      i++;
      opts[key] = message(type !== 'select', true);
      if (src[i] !== '}') fail('unclosed option');
      i++;
    }
    if (!opts.other) fail(`${type} needs an "other" option`);
    if (type === 'select') return { t: 'select', name, opts };
    return { t: 'plural', name, ord: type === 'selectordinal', offset, opts };
  }

  const ast = message(false, false);
  if (i < src.length) fail('unexpected }');
  return ast;
}

/** @typedef {Record<string, string | number | boolean | null | undefined>} Params */

/**
 * Seconds as m:ss, or h:mm:ss from an hour up (track and album lengths).
 * @param {number} s
 */
export function duration(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** @type {Map<string, Intl.NumberFormat>} */
const NF = new Map();
/** @type {Map<string, Intl.PluralRules>} */
const PR = new Map();

/** @param {string} lang @param {string} style */
function numberFormat(lang, style) {
  const k = `${lang}|${style}`;
  let f = NF.get(k);
  if (!f) {
    /** @type {Intl.NumberFormatOptions} */
    const o =
      style === 'integer'
        ? { maximumFractionDigits: 0 }
        : style === 'percent'
          ? { style: 'percent' }
          : style === '::compact' || style === 'compact'
            ? { notation: 'compact' }
            : /^::\.0+$/.test(style)
              ? { minimumFractionDigits: style.length - 3, maximumFractionDigits: style.length - 3 }
              : {};
    f = new Intl.NumberFormat(safeLang(lang), o);
    NF.set(k, f);
  }
  return f;
}

/** @param {string} lang @param {boolean} ord */
function pluralRules(lang, ord) {
  const k = `${lang}|${ord}`;
  let r = PR.get(k);
  if (!r) {
    r = new Intl.PluralRules(safeLang(lang), { type: ord ? 'ordinal' : 'cardinal' });
    PR.set(k, r);
  }
  return r;
}

/* pseudo-locales (en-XA, ar-XB) are valid tags; anything Intl refuses formats as English */
/** @param {string} lang */
function safeLang(lang) {
  try {
    return Intl.getCanonicalLocales(lang)[0] || 'en';
  } catch {
    return 'en';
  }
}

/**
 * @param {Node[]} ast
 * @param {Params} params
 * @param {string} lang
 * @returns {string}
 */
export function format(ast, params, lang) {
  return run(ast, params, lang, null);
}

/** @param {Node[]} ast @param {Params} p @param {string} lang @param {number | null} hash */
function run(ast, p, lang, hash) {
  let out = '';
  for (const n of ast) {
    if (typeof n === 'string') out += n;
    else if (n.t === 'hash') out += hash == null ? '#' : numberFormat(lang, '').format(hash);
    else if (n.t === 'arg') {
      const v = p[n.name];
      out += v == null ? `{${n.name}}` : typeof v === 'number' ? numberFormat(lang, '').format(v) : String(v);
    } else if (n.t === 'num') out += numberFormat(lang, n.style).format(Number(p[n.name] ?? 0));
    else if (n.t === 'dur') out += duration(Number(p[n.name] ?? 0));
    else if (n.t === 'select') {
      const v = String(p[n.name] ?? 'other');
      out += run(n.opts[v] ?? n.opts.other, p, lang, hash);
    } else {
      const v = Number(p[n.name] ?? 0);
      const exact = n.opts[`=${v}`];
      const rel = v - n.offset;
      const opt = exact ?? n.opts[pluralRules(lang, n.ord).select(rel)] ?? n.opts.other;
      out += run(opt, p, lang, rel);
    }
  }
  return out;
}

/**
 * The argument names a message reads (translations must use the same ones).
 * @param {Node[]} ast
 * @returns {string[]}
 */
export function argNames(ast) {
  /** @type {Set<string>} */
  const s = new Set();
  /** @param {Node[]} a */
  const walk = (a) => {
    for (const n of a) {
      if (typeof n === 'string' || n.t === 'hash') continue;
      s.add(n.name);
      if (n.t === 'plural' || n.t === 'select') Object.values(n.opts).forEach(walk);
    }
  };
  walk(ast);
  return [...s].sort();
}

/**
 * Maps every piece of literal text in a message (pseudo-locales transform only words,
 * never argument names or option keys).
 * @param {Node[]} ast
 * @param {(s: string) => string} fn
 * @returns {Node[]}
 */
export function mapText(ast, fn) {
  return ast.map((n) => {
    if (typeof n === 'string') return fn(n);
    if (n.t === 'plural' || n.t === 'select')
      return { ...n, opts: Object.fromEntries(Object.entries(n.opts).map(([k, v]) => [k, mapText(v, fn)])) };
    return n;
  });
}
