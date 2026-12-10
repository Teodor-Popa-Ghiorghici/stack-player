/* Pure: brings one area's stored values up to its schema version and fills defaults.
   Stored shape per area: {_v: number, ...values}. Unknown keys are dropped so a
   removed setting does not linger; a value of the wrong type falls back to default. */

/**
 * @typedef {object} AreaSchema
 * @property {string} area          matches the file name: schema/<area>.js
 * @property {number} version       bump when a migration is added
 * @property {Record<string, unknown>} defaults
 * @property {Record<number, (old: Record<string, any>) => Record<string, any>>} [migrations]
 *   migrations[n] turns version n-1 values into version n values
 */

/**
 * @param {AreaSchema} schema
 * @param {unknown} stored
 * @returns {{values: Record<string, unknown>, migrated: boolean}}
 */
export function migrateArea(schema, stored) {
  const src = stored && typeof stored === 'object' && !Array.isArray(stored) ? { ...stored } : {};
  let v =
    typeof (/** @type {any} */ (src)._v) === 'number'
      ? /** @type {any} */ (src)._v
      : schema.version;
  /** @type {Record<string, any>} */
  let vals = { ...src };
  delete vals._v;
  let migrated = false;
  if (v > schema.version) {
    /* written by a newer app: keep what still type-checks, do not downgrade-migrate */
    v = schema.version;
    migrated = true;
  }
  while (v < schema.version) {
    v++;
    const step = schema.migrations?.[v];
    if (step) vals = step(vals);
    migrated = true;
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, def] of Object.entries(schema.defaults)) {
    out[k] = k in vals && sameType(vals[k], def) ? vals[k] : def;
  }
  return { values: out, migrated };
}

/** @param {unknown} a @param {unknown} b */
const sameType = (a, b) =>
  Array.isArray(b)
    ? Array.isArray(a)
    : b === null
      ? true
      : typeof a === typeof b && !Array.isArray(a);
