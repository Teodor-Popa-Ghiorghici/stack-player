/* Smart playlist rules to SQL. Pure: the result is a WHERE clause with `?` placeholders,
   its arguments, an ORDER BY and a LIMIT, for `SELECT ... FROM tracks t`. Values never
   enter the SQL text; field names and operators come from fixed tables, so a rule saved
   in the database cannot inject anything. A rule that is not complete yet (the builder
   while typing) is skipped, not an error: the list keeps showing what the rest select. */
import { FIELDS, OPS, SORTS } from './fields.js';

/**
 * @typedef {{field: string, op: string, value?: unknown, value2?: unknown}} Rule
 * @typedef {{match: 'all' | 'any', rules: (Rule | Group)[]}} Group
 * @typedef {Group & {limit?: number | null, sort?: string, desc?: boolean}} SmartRules
 * @typedef {{where: string, args: (string | number)[], order: string, limit: number | null}} Sql
 */

const DAY = 86400000;
export const MAX_LIMIT = 100000;

/** @returns {SmartRules} */
export const emptyRules = () => ({ match: 'all', rules: [], limit: null, sort: 'artist', desc: false });

/** @param {unknown} v */
const num = (v) => (v === '' || v == null || typeof v === 'boolean' ? NaN : Number(v));
/** 'YYYY-MM-DD' (or a number of ms) to ms since 1970, UTC. @param {unknown} v */
function dateMs(v) {
  if (typeof v === 'number') return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
}
/** @param {unknown} r @returns {r is Group} */
const isGroup = (r) => !!r && typeof r === 'object' && Array.isArray(/** @type {any} */ (r).rules);

/** One rule as SQL, or null when it is not complete. @param {Rule} r @param {number} now */
function ruleSql(r, now) {
  const f = FIELDS[r.field];
  if (!f || !OPS[f.type].includes(r.op)) return null;
  const x = f.sql;
  if (f.type === 'text') {
    const v = String(r.value ?? '');
    if (!v && r.op !== 'is' && r.op !== 'isNot') return null;
    const lv = v.toLowerCase();
    switch (r.op) {
      case 'is': return { sql: `lower(${x}) = ?`, args: [lv] };
      case 'isNot': return { sql: `lower(${x}) != ?`, args: [lv] };
      case 'contains': return { sql: `instr(lower(${x}), ?) > 0`, args: [lv] };
      case 'notContains': return { sql: `instr(lower(${x}), ?) = 0`, args: [lv] };
      case 'startsWith': return { sql: `substr(lower(${x}), 1, ?) = ?`, args: [[...lv].length, lv] };
      case 'endsWith': return { sql: `substr(lower(${x}), -?) = ?`, args: [[...lv].length, lv] };
    }
  }
  if (f.type === 'number') {
    const a = num(r.value);
    if (!Number.isFinite(a)) return null;
    if (r.op === 'between') {
      const b = num(r.value2);
      if (!Number.isFinite(b)) return null;
      return { sql: `${x} BETWEEN ? AND ?`, args: [Math.min(a, b), Math.max(a, b)] };
    }
    const sym = /** @type {Record<string, string>} */ ({ eq: '=', gt: '>', gte: '>=', lt: '<', lte: '<=' })[r.op];
    if (r.op === 'ne') return { sql: `(${x} IS NULL OR ${x} != ?)`, args: [a] };
    return { sql: `${x} ${sym} ?`, args: [a] };
  }
  if (f.type === 'date') {
    if (r.op === 'inLast' || r.op === 'notInLast') {
      const days = num(r.value);
      if (!Number.isFinite(days) || days < 0) return null;
      const cut = now - days * DAY;
      return r.op === 'inLast' ? { sql: `${x} >= ?`, args: [cut] } : { sql: `(${x} IS NULL OR ${x} < ?)`, args: [cut] };
    }
    const ms = dateMs(r.value);
    if (!Number.isFinite(ms)) return null;
    return r.op === 'before' ? { sql: `${x} < ?`, args: [ms] } : { sql: `${x} >= ?`, args: [ms + DAY] };
  }
  /* set: labels */
  const v = String(r.value ?? '').trim();
  if (!v) return null;
  return { sql: `t.id ${r.op === 'has' ? 'IN' : 'NOT IN'} (${x})`, args: [v] };
}

/** @param {Group} g @param {number} now @param {number} depth @returns {{sql: string, args: (string | number)[]} | null} */
function groupSql(g, now, depth) {
  if (depth > 4) return null;
  const parts = [];
  const args = [];
  for (const r of g.rules || []) {
    const s = isGroup(r) ? groupSql(r, now, depth + 1) : ruleSql(/** @type {Rule} */ (r), now);
    if (!s) continue;
    parts.push(s.sql);
    args.push(...s.args);
  }
  if (!parts.length) return null;
  return { sql: parts.length === 1 ? parts[0] : `(${parts.join(g.match === 'any' ? ' OR ' : ' AND ')})`, args };
}

/**
 * @param {SmartRules} rules
 * @param {{now: number, seed?: number}} o now in ms, so "in the last 90 days" is testable;
 *   seed fixes a random order, so pages of one list agree and the list does not reshuffle
 *   every time it is drawn
 * @returns {Sql}
 */
export function toSql(rules, o) {
  const g = groupSql(rules, o.now, 0);
  const key = rules.sort && SORTS[rules.sort] ? rules.sort : 'artist';
  const dir = rules.desc ? ' DESC' : '';
  /* a multiplicative hash of the id: an integer literal, never user text */
  const seed = Math.abs(Math.trunc(Number(o.seed) || 0)) % 4294967291;
  const order = key === 'random' ? `((t.id * 2654435761 + ${seed}) % 4294967291), t.id` : `${SORTS[key].map((c) => c + dir).join(', ')}, t.id`;
  const n = num(rules.limit);
  return { where: g ? g.sql : '1', args: g ? g.args : [], order, limit: Number.isFinite(n) && n > 0 ? Math.min(Math.trunc(n), MAX_LIMIT) : null };
}

/** Rules that the translator would skip, by path ([2], [3, 0] ...), so the builder can mark them.
 * @param {Group} g @returns {number[][]} */
export function incomplete(g, path = /** @type {number[]} */ ([])) {
  /** @type {number[][]} */
  const out = [];
  (g.rules || []).forEach((r, i) => {
    if (isGroup(r)) out.push(...incomplete(r, [...path, i]));
    else if (!ruleSql(/** @type {Rule} */ (r), 0)) out.push([...path, i]);
  });
  return out;
}

/** Keeps only what the schema allows, so a rules object from disk or IPC is safe to store.
 * @param {any} x @returns {SmartRules} */
export function cleanRules(x) {
  /** @param {any} g @param {number} d @returns {Group} */
  const group = (g, d) => ({
    match: g?.match === 'any' ? 'any' : 'all',
    rules: (Array.isArray(g?.rules) ? g.rules : []).slice(0, 50).flatMap((/** @type {any} */ r) =>
      isGroup(r) ? (d < 4 ? [group(r, d + 1)] : [])
        : r && typeof r === 'object' && typeof r.field === 'string' && typeof r.op === 'string'
          ? [{ field: r.field, op: r.op, value: scalar(r.value), ...(r.value2 !== undefined ? { value2: scalar(r.value2) } : {}) }]
          : []),
  });
  const n = num(x?.limit);
  return {
    ...group(x, 0),
    limit: Number.isFinite(n) && n > 0 ? Math.min(Math.trunc(n), MAX_LIMIT) : null,
    sort: typeof x?.sort === 'string' && SORTS[x.sort] ? x.sort : 'artist',
    desc: !!x?.desc,
  };
}
/** @param {unknown} v @returns {string | number} */
const scalar = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : String(v ?? '').slice(0, 200));
