/* Roadmap speed targets (docs/roadmap.md "Speed targets") and the pure maths the probes
   need, so every number in the table is computed the same way everywhere. */

/**
 * @typedef {{id: string, label: string, budget: number, unit: string, better: 'lower' | 'higher'}} Budget
 * @typedef {{value: number | null, note?: string}} Probe
 * @typedef {Budget & Probe & {status: 'pass' | 'miss' | 'n/a'}} Row
 */

/** @type {Budget[]} */
export const BUDGETS = [
  { id: 'coldStart', label: 'Cold start to ready', budget: 1000, unit: 'ms', better: 'lower' },
  { id: 'playToAudio', label: 'Play to first audio', budget: 150, unit: 'ms', better: 'lower' },
  { id: 'nextGap', label: 'Next track gap', budget: 50, unit: 'ms', better: 'lower' },
  { id: 'seekToAudio', label: 'Seek to audio (p95)', budget: 50, unit: 'ms', better: 'lower' },
  { id: 'search', label: 'Search latency', budget: 50, unit: 'ms', better: 'lower' },
  {
    id: 'scrollFps',
    label: 'Scroll frame rate (p95 frame)',
    budget: 58,
    unit: 'fps',
    better: 'higher',
  },
  { id: 'idleCpu', label: 'Idle CPU (paused)', budget: 1, unit: '%', better: 'lower' },
  { id: 'memory', label: 'Memory while playing', budget: 300, unit: 'MB', better: 'lower' },
];

/** @param {Record<string, Probe>} results @returns {Row[]} */
export function evaluate(results) {
  return BUDGETS.map((b) => {
    const r = results[b.id] || { value: null, note: 'not measured' };
    const status =
      r.value === null || !Number.isFinite(r.value)
        ? 'n/a'
        : (b.better === 'lower' ? r.value <= b.budget : r.value >= b.budget)
          ? 'pass'
          : 'miss';
    return { ...b, ...r, status };
  });
}

/** @param {Row[]} rows */
export function renderTable(rows) {
  const cell = (/** @type {Row} */ r) => (r.value === null ? '-' : `${round(r.value)} ${r.unit}`);
  const head = '| Probe | Value | Budget | Result | Note |\n| --- | --- | --- | --- | --- |';
  return [
    head,
    ...rows.map(
      (r) =>
        `| ${r.label} | ${cell(r)} | ${r.better === 'lower' ? '<=' : '>='} ${r.budget} ${r.unit} | ${r.status} | ${r.note || ''} |`,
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
