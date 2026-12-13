/* Roadmap speed targets (docs/roadmap.md "Speed targets") and the pure maths the probes
   need, so every number in the table is computed the same way everywhere. */

/**
 * @typedef {{id: string, label: string, budget: number, unit: string, better: 'lower' | 'higher'}} Budget
 * @typedef {{value: number | null, note?: string}} Probe
 * @typedef {Budget & Probe & {limit: number, status: 'pass' | 'tolerated' | 'miss' | 'n/a'}} Row
 */

/** CI runners are noisier than a laptop: a check fails only past the budget plus this much (B23). */
export const TOLERANCE = 0.2;

/** The number a check fails at: the budget with the CI tolerance on the bad side. @param {Budget} b */
export const limitOf = (b) => (b.better === 'lower' ? b.budget * (1 + TOLERANCE) : b.budget / (1 + TOLERANCE));

/** @type {Budget[]} */
export const BUDGETS = [
  { id: 'coldStart', label: 'Cold start to ready', budget: 1000, unit: 'ms', better: 'lower' },
  { id: 'playToAudio', label: 'Play to first audio', budget: 150, unit: 'ms', better: 'lower' },
  { id: 'nextGap', label: 'Next track gap', budget: 50, unit: 'ms', better: 'lower' },
  { id: 'seekToAudio', label: 'Seek to audio (p95)', budget: 50, unit: 'ms', better: 'lower' },
  { id: 'search', label: 'Search keystroke, 20,000 tracks (p95)', budget: 50, unit: 'ms', better: 'lower' },
  {
    id: 'scrollFps',
    label: 'Scroll the library, 20,000 tracks (p95 frame)',
    budget: 58,
    unit: 'fps',
    better: 'higher',
  },
  { id: 'importTime', label: 'Import 1,000 files', budget: 60, unit: 's', better: 'lower' },
  { id: 'idleCpu', label: 'Idle CPU (paused, worst screen)', budget: 1, unit: '%', better: 'lower' },
  { id: 'playCpu', label: 'CPU while playing (face, lyrics panel)', budget: 15, unit: '%', better: 'lower' },
  /* ADR 010: 300 MB was set before anyone measured Electron; an empty window is 287 MB private on
     Linux, so the budget is what the app really needs (PLATFORM below: Windows CI 411-421 MB,
     Linux CI 543-585 MB with the runner's software GL). Cold start on Linux CI ranged 1.0-1.5 s
     between runner hosts for the same code; Windows CI 0.86-1.0 s */
  { id: 'memory', label: 'Memory while playing (private, whole process tree)', budget: 420, unit: 'MB', better: 'lower' },
];

/** Budgets that differ by system, set from the CI runs (ADR 010). @type {Record<string, Record<string, number>>} */
const PLATFORM = { win32: { memory: 420 }, linux: { memory: 520, coldStart: 1800 } };

/** @param {Budget} b @returns {Budget} */
const forPlatform = (b) => ({ ...b, budget: PLATFORM[process.platform]?.[b.id] ?? b.budget });

/** @param {Record<string, Probe>} results @returns {Row[]} */
export function evaluate(results) {
  return BUDGETS.map(forPlatform).map((b) => {
    const r = results[b.id] || { value: null, note: 'not measured' };
    const limit = limitOf(b);
    const within = (/** @type {number} */ v, /** @type {number} */ to) => (b.better === 'lower' ? v <= to : v >= to);
    const status =
      r.value === null || !Number.isFinite(r.value)
        ? 'n/a'
        : within(r.value, b.budget)
          ? 'pass'
          : within(r.value, limit)
            ? 'tolerated'
            : 'miss';
    return { ...b, ...r, limit, status };
  });
}

/** @param {Row[]} rows */
export function renderTable(rows) {
  const cell = (/** @type {Row} */ r) => (r.value === null ? '-' : `${round(r.value)} ${r.unit}`);
  const head = '| Probe | Value | Budget | Fails at | Result | Note |\n| --- | --- | --- | --- | --- | --- |';
  return [
    head,
    ...rows.map(
      (r) =>
        `| ${r.label} | ${cell(r)} | ${r.better === 'lower' ? '<=' : '>='} ${r.budget} ${r.unit} | ${r.better === 'lower' ? '>' : '<'} ${round(r.limit)} ${r.unit} | ${r.status} | ${r.note || ''} |`,
    ),
  ].join('\n');
}

/** @param {number} v */
const round = (v) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);

/** Index of the first sample louder than `floor` (default -80 dBFS), as ms. @param {ArrayLike<number>} s @param {number} rate */
export function firstSoundMs(s, rate, floor = 1e-4) {
  for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) > floor) return (i / rate) * 1000;
  return null;
}

/** Longest run of digital silence after the first sound, in ms. @param {ArrayLike<number>} s @param {number} rate */
export function longestGapMs(s, rate, floor = 1e-6) {
  let started = false;
  let run = 0;
  let best = 0;
  for (let i = 0; i < s.length; i++) {
    const quiet = Math.abs(s[i]) <= floor;
    if (!started) {
      started = !quiet;
      continue;
    }
    run = quiet ? run + 1 : 0;
    if (run > best) best = run;
  }
  return started ? (best / rate) * 1000 : null;
}

/** p95 frame interval and the frame rate it implies. @param {number[]} intervals ms */
export function frameStats(intervals) {
  if (!intervals.length) return null;
  const sorted = [...intervals].sort((a, b) => a - b);
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  return { p95, fps: 1000 / p95 };
}

/** @param {number[]} xs */
export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};

/** Channel 0 of a WAV file (32-bit float or 16-bit PCM). @param {Uint8Array} buf */
export function wavChannel0(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = 12;
  let fmt = 0;
  let ch = 1;
  let rate = 0;
  let bits = 0;
  while (off + 8 <= v.byteLength) {
    const id = String.fromCharCode(...buf.subarray(off, off + 4));
    const len = v.getUint32(off + 4, true);
    if (id === 'fmt ') {
      fmt = v.getUint16(off + 8, true);
      ch = v.getUint16(off + 10, true);
      rate = v.getUint32(off + 12, true);
      bits = v.getUint16(off + 22, true);
    } else if (id === 'data') {
      const step = (bits / 8) * ch;
      const n = Math.floor(Math.min(len, v.byteLength - off - 8) / step);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const p = off + 8 + i * step;
        out[i] = fmt === 3 ? v.getFloat32(p, true) : v.getInt16(p, true) / 32768;
      }
      return { sampleRate: rate, samples: out };
    }
    off += 8 + len + (len & 1);
  }
  throw new Error('WAV without a data chunk');
}
