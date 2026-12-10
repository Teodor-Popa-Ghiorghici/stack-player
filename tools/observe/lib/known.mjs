/* Console errors the harness tolerates. Each entry needs a reason, so the list stays a
   record of decisions instead of a place errors go to be forgotten. */

/** @typedef {{pattern: string, reason: string, regex?: boolean}} Known */

/** @param {unknown} list @returns {Known[]} */
export function checkKnown(list) {
  if (!Array.isArray(list)) throw new Error('known.json must be a list');
  return list.map((k, i) => {
    if (!k || typeof k.pattern !== 'string' || !k.pattern)
      throw new Error(`known.json[${i}]: pattern is required`);
    if (typeof k.reason !== 'string' || k.reason.trim().length < 8)
      throw new Error(`known.json[${i}]: give a reason (8+ characters)`);
    if (k.regex) new RegExp(k.pattern);
    return k;
  });
}

/**
 * @param {string[]} errors
 * @param {Known[]} known
 * @returns {{unknown: string[], tolerated: {message: string, reason: string}[]}}
 */
export function splitErrors(errors, known) {
  /** @type {string[]} */
  const unknown = [];
  /** @type {{message: string, reason: string}[]} */
  const tolerated = [];
  for (const message of errors) {
    const k = known.find((x) =>
      x.regex ? new RegExp(x.pattern).test(message) : message.includes(x.pattern),
    );
    if (k) tolerated.push({ message, reason: k.reason });
    else unknown.push(message);
  }
  return { unknown, tolerated };
}

/** The same error reaches us twice (page event and forwarded log): keep one. @param {string[]} list */
export const uniq = (list) => [...new Set(list.map((s) => s.trim()))].filter(Boolean);
