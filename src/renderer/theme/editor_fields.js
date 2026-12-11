/* The editor's rows: one per token (a colour well and its hex, a font list, a number) and
   one per texture surface. Every input carries data-edit, the JSON path it changes; the
   editor turns its input and change events into the theme.edit command. */
import { TOKENS, GROUPS, SURFACES, PATTERNS, BLENDS, defaults } from '../../shared/theme/tokens.js';
import { solid } from '../../shared/theme/contrast.js';

/** @typedef {(k: string, p?: Record<string, any>) => string} T */

/** @param {string} tag @param {string} [cls] @param {string} [text] */
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/** @param {Array<string | number>} path @param {string} type @param {string} [kind] */
function input(path, type, kind) {
  const i = /** @type {HTMLInputElement} */ (el('input', 'th-in'));
  i.type = type;
  i.dataset.edit = JSON.stringify(path);
  i.dataset.as = kind || (type === 'number' || type === 'range' ? 'num' : 'text');
  return i;
}
/** @param {Array<string | number>} path @param {Array<[string, string]>} options value, words @param {string} value */
function select(path, options, value) {
  const s = /** @type {HTMLSelectElement} */ (el('select', 'th-in'));
  s.dataset.edit = JSON.stringify(path);
  s.dataset.as = 'text';
  for (const [v, words] of options) {
    const o = /** @type {HTMLOptionElement} */ (el('option', '', words));
    o.value = v;
    s.append(o);
  }
  s.value = value;
  return s;
}
/** A colour well (no alpha) beside its hex field (alpha allowed where the token takes it). @param {Array<string | number>} path @param {string} value */
function colour(path, value) {
  const well = input(path, 'color');
  well.value = solid(value);
  const hex = input(path, 'text');
  hex.value = value;
  hex.size = 9;
  hex.spellcheck = false;
  return [well, hex];
}

/** @param {any} theme @param {T} t */
export function tokenRows(theme, t) {
  const all = { ...defaults(), ...(theme.tokens || {}) };
  const out = el('div', 'th-tokens');
  for (const g of GROUPS) {
    out.append(el('h3', 'th-group', t(`theme:group.${g}`)));
    for (const tk of TOKENS.filter((x) => x.group === g)) {
      const row = el('label', 'th-row');
      /* a token's id is a name in the theme file, not a word: zxx = no language */
      const id = el('code', 'th-name', tk.name); // i18n-ok: token id
      id.lang = 'zxx'; id.translate = false;
      row.append(id);
      const path = ['tokens', tk.name], v = all[tk.name];
      if (tk.kind === 'ink' || tk.kind === 'color') row.append(...colour(path, String(v)));
      else if (tk.kind === 'font') { const i = input(path, 'text'); i.value = String(v); i.className += ' th-wide'; row.append(i); }
      else {
        const i = input(path, 'number');
        i.min = String(tk.min); i.max = String(tk.max); i.step = tk.kind === 'px' ? '1' : '0.05'; i.value = String(v);
        row.append(i);
      }
      if (theme.tokens && tk.name in theme.tokens) row.classList.add('th-set');
      out.append(row);
    }
  }
  return out;
}

/** What a surface gets when its kind is picked: a visible start, not an empty one. @param {string} kind */
export function textureFor(kind) {
  if (kind === 'color') return { kind, color: '#808080', opacity: 0.3, blend: 'overlay' };
  if (kind === 'gradient') return { kind, angle: 180, stops: [['#000000', 0], ['#ffffff', 1]], opacity: 0.25, blend: 'overlay' };
  if (kind === 'pattern') return { kind, pattern: 'grain', seed: 1, tint: '#808080', opacity: 0.3, blend: 'overlay' };
  return undefined;
}

/** @param {any} theme @param {T} t @param {string[]} images */
export function textureRows(theme, t, images) {
  const out = el('div', 'th-textures');
  out.append(el('h3', 'th-group', t('theme:group.textures')));
  for (const s of SURFACES) {
    const tx = (theme.textures || {})[s], base = ['textures', s];
    const row = el('div', 'th-row th-tex');
    row.append(el('span', 'th-name', t(`theme:surface.${s}`)));
    const kinds = ['none', 'color', 'gradient', 'pattern', ...(images.length || tx?.kind === 'image' ? ['image'] : [])];
    row.append(select([...base, 'kind'], kinds.map((k) => [k, t(`theme:kind.${k}`)]), tx ? tx.kind : 'none'));
    if (tx?.kind === 'color') row.append(...colour([...base, 'color'], tx.color));
    if (tx?.kind === 'gradient') {
      const a = input([...base, 'angle'], 'number'); a.min = '0'; a.max = '360'; a.value = String(tx.angle);
      row.append(a, ...tx.stops.flatMap((/** @type {any} */ st, /** @type {number} */ i) => colour([...base, 'stops', i, 0], st[0])));
    }
    if (tx?.kind === 'pattern') {
      row.append(select([...base, 'pattern'], PATTERNS.map((p) => [p, t(`theme:pattern.${p}`)]), tx.pattern));
      const seed = input([...base, 'seed'], 'number'); seed.min = '0'; seed.value = String(tx.seed); seed.title = t('theme:field.seed');
      row.append(seed, ...colour([...base, 'tint'], tx.tint));
    }
    if (tx?.kind === 'image') row.append(select([...base, 'src'], images.map((n) => [n, n.replace(/^images\//, '')]), tx.src));
    if (tx) {
      const op = input([...base, 'opacity'], 'range'); op.min = '0'; op.max = '1'; op.step = '0.05'; op.value = String(tx.opacity ?? 1); op.title = t('theme:field.opacity');
      row.append(op, select([...base, 'blend'], BLENDS.map((b) => [b, t(`theme:blend.${b}`)]), tx.blend || 'normal'));
    }
    out.append(row);
  }
  return out;
}
