/* Command line of `npm run observe -- <scenario> [options]`. Pure, so it is tested. */
import { parseArgs } from 'node:util';

export const USAGE = `usage: npm run observe -- <scenario|file.mjs|file.json> [options]
  --library <folder>     open this folder in the app (passed as a launch argument)
  --set area.key=value   pre-seed a setting (repeatable), e.g. --set app.lang=de
  --size 1280x720        window content size
  --out <dir>            output folder (default artifacts/observe/<scenario>-<time>)
  --baselines <dir>      baseline root (default tests/baselines)
  --update-baselines     copy this run's screenshots over the baselines
  --threshold 0.001      share of changed pixels that fails a visual diff
  --known <file>         known console errors (default tools/observe/known.json)
  --no-sheet             skip the contact sheet
  --scale 1.5            UI scale (device scale factor), e.g. 1.5 for 150 %`;

/**
 * @typedef {object} ObserveArgs
 * @property {string} scenario
 * @property {string | undefined} library
 * @property {Record<string, Record<string, unknown>>} set   {area: {key: value}}
 * @property {{width: number, height: number}} size
 * @property {string | undefined} out
 * @property {string | undefined} baselines
 * @property {boolean} updateBaselines
 * @property {number} threshold
 * @property {string | undefined} known
 * @property {boolean} sheet
 * @property {number} [scale]   B19: device scale factor
 */

/** @param {string[]} argv @returns {ObserveArgs} */
export function parseObserveArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      library: { type: 'string' },
      set: { type: 'string', multiple: true },
      size: { type: 'string', default: '1280x720' },
      out: { type: 'string' },
      baselines: { type: 'string' },
      'update-baselines': { type: 'boolean', default: false },
      threshold: { type: 'string', default: '0.001' },
      known: { type: 'string' },
      'no-sheet': { type: 'boolean', default: false },
      scale: { type: 'string' },
    },
  });
  if (positionals.length !== 1) throw new Error(USAGE);
  const m = /^(\d+)x(\d+)$/.exec(values.size || '');
  if (!m) throw new Error(`--size must look like 1280x720, got ${values.size}`);
  const scale = values.scale == null ? undefined : Number(values.scale);
  if (scale !== undefined && !(scale >= 0.5 && scale <= 4)) throw new Error('--scale must be within 0.5..4');
  const threshold = Number(values.threshold);
  if (!(threshold >= 0 && threshold <= 1)) throw new Error('--threshold must be within 0..1');
  /** @type {Record<string, Record<string, unknown>>} */
  const set = {};
  for (const s of values.set || []) {
    const kv = /^([a-z][\w-]*)\.([\w.-]+)=(.*)$/i.exec(s);
    if (!kv) throw new Error(`--set must look like area.key=value, got ${s}`);
    (set[kv[1]] ||= {})[kv[2]] = parseValue(kv[3]);
  }
  return {
    scenario: positionals[0],
    library: values.library,
    set,
    size: { width: Number(m[1]), height: Number(m[2]) },
    out: values.out,
    baselines: values.baselines,
    updateBaselines: !!values['update-baselines'],
    threshold,
    known: values.known,
    sheet: !values['no-sheet'],
    ...(scale ? { scale } : {}),
  };
}

/** JSON when it parses (numbers, booleans, arrays), else the raw string. @param {string} v */
function parseValue(v) {
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}
