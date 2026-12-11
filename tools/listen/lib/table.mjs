/* Plain-text tables for suite output. */

/** @param {unknown} v */
const cell = (v) =>
  typeof v === 'number' ? (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : v > 0 ? 'inf' : '-inf') : String(v ?? '');

/**
 * @param {string[]} cols
 * @param {Record<string, unknown>[]} rows
 * @returns {string}
 */
export function table(cols, rows) {
  const cells = rows.map((r) => cols.map((c) => cell(r[c])));
  const w = cols.map((c, i) => Math.max(c.length, ...cells.map((r) => r[i].length)));
  const line = (/** @type {string[]} */ r) => r.map((v, i) => v.padEnd(w[i])).join('  ').trimEnd();
  return [line(cols), line(w.map((n) => '-'.repeat(n))), ...cells.map(line)].join('\n');
}
