/* Scenario files and their steps. A scenario is {name, steps} where steps is a list or a
   function of {commandIds} (so a tour can visit whatever views exist today). */
import { readFileSync } from 'node:fs';
import { isAbsolute, join, resolve, extname, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const SCENARIO_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'scenarios');

/**
 * @typedef {{path: string, equals?: unknown, not?: unknown, gt?: number}} StateMatch
 * @typedef {object} Step
 * @property {string | string[]} [command]   id, or candidates: the first registered one runs
 * @property {unknown} [args]
 * @property {string} [click]                data-testid
 * @property {string} [key]                  e.g. "Space", "Control+K"
 * @property {StateMatch | ((s: Record<string, any>) => boolean)} [wait]
 * @property {string} [screenshot]           file name without .png
 * @property {number} [sleep]                ms
 * @property {string} [evaluate]             expression run in the page
 * @property {boolean} [quit]                run app.quit and expect the process to end
 * @property {boolean} [optional]            skip (not fail) when the command or test id is absent
 * @property {number} [timeout]              ms for wait and click (default 5000)
 * @property {string} [label]
 * @typedef {{name: string, steps: Step[] | ((env: {commandIds: string[]}) => Step[])}} Scenario
 */

const KINDS = ['command', 'click', 'key', 'wait', 'screenshot', 'sleep', 'evaluate', 'quit'];

/** @param {Step} s @returns {string} */
export function stepKind(s) {
  const k = KINDS.filter((x) => s[/** @type {keyof Step} */ (x)] !== undefined);
  if (k.length !== 1)
    throw new Error(`a step needs exactly one of ${KINDS.join(', ')}: ${show(s)}`);
  return k[0];
}

/** @param {Step} s */
export function stepLabel(s) {
  if (s.label) return s.label;
  const k = stepKind(s);
  const v = s[/** @type {keyof Step} */ (k)];
  if (k === 'wait') return typeof v === 'function' ? 'wait (predicate)' : `wait ${show(v)}`;
  if (k === 'quit') return 'quit';
  return `${k} ${Array.isArray(v) ? v.join(' | ') : String(v)}`;
}

/** @param {string | string[]} want @param {string[]} ids @returns {string | null} */
export function pickCommand(want, ids) {
  for (const id of Array.isArray(want) ? want : [want]) if (ids.includes(id)) return id;
  return null;
}

/** @param {StateMatch | ((s: Record<string, any>) => boolean)} m @param {Record<string, any>} state */
export function matchState(m, state) {
  if (typeof m === 'function') return !!m(state);
  /** @type {any} */
  let v = state;
  for (const p of m.path.split('.')) v = v == null ? undefined : v[p];
  if ('equals' in m && JSON.stringify(v) !== JSON.stringify(m.equals)) return false;
  if ('not' in m && JSON.stringify(v) === JSON.stringify(m.not)) return false;
  if (m.gt !== undefined && !(typeof v === 'number' && v > m.gt)) return false;
  return true;
}

/** @param {Scenario} sc @param {{commandIds: string[]}} env @returns {Step[]} */
export function expandSteps(sc, env) {
  const steps = typeof sc.steps === 'function' ? sc.steps(env) : sc.steps;
  if (!Array.isArray(steps)) throw new Error(`scenario ${sc.name}: steps must be a list`);
  steps.forEach(stepKind);
  return steps;
}

/** "tour" → scenarios/tour.mjs; a path → that file (.mjs default export, or .json). @param {string} ref @returns {Promise<Scenario>} */
export async function loadScenario(ref) {
  const file = /[\\/]|\.m?js$|\.json$/.test(ref)
    ? isAbsolute(ref)
      ? ref
      : resolve(ref)
    : join(SCENARIO_DIR, `${ref}.mjs`);
  /** @type {any} */
  const sc =
    extname(file) === '.json'
      ? JSON.parse(readFileSync(file, 'utf8'))
      : (await import(pathToFileURL(file).href)).default;
  if (!sc || typeof sc.name !== 'string' || !/^[\w-]+$/.test(sc.name))
    throw new Error(`${file}: a scenario needs a name made of letters, digits, - or _`);
  return sc;
}

/** @param {unknown} v */
const show = (v) => JSON.stringify(v)?.slice(0, 80);
