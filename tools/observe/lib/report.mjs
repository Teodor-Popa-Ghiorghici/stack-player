/* report.md: one line per step, then errors and visual diffs, so a reader sees the
   verdict in the first lines. */

/**
 * @typedef {{n: number, label: string, status: 'pass' | 'fail' | 'skip', ms: number, note?: string}} StepResult
 * @typedef {{name: string, status: 'same' | 'changed' | 'new' | 'updated', ratio?: number, note?: string}} DiffResult
 */

/**
 * @param {{
 *   scenario: string, platform: string, pass: boolean, steps: StepResult[],
 *   errors: string[], tolerated: {message: string, reason: string}[],
 *   diffs: DiffResult[], sheet?: string | null, coldStartMs?: number,
 * }} r
 */
export function renderReport(r) {
  const icon = { pass: 'ok', fail: 'FAIL', skip: 'skip' };
  const L = [
    `# observe: ${r.scenario} (${r.platform}) ${r.pass ? 'PASS' : 'FAIL'}`,
    '',
    ...(r.coldStartMs !== undefined ? [`Launch to ready: ${r.coldStartMs} ms`, ''] : []),
    ...(r.sheet ? [`Contact sheet: ${r.sheet}`, ''] : []),
    '## Steps',
    '',
    ...r.steps.map(
      (s) =>
        `${String(s.n).padStart(2)}. [${icon[s.status]}] ${s.label} (${s.ms} ms)${s.note ? ` - ${s.note}` : ''}`,
    ),
    '',
    `## Console errors: ${r.errors.length}`,
    '',
    ...r.errors.map((e) => `- ${oneLine(e)}`),
    ...(r.tolerated.length ? ['', `Tolerated (known.json): ${r.tolerated.length}`, ''] : []),
    ...r.tolerated.map((t) => `- ${oneLine(t.message)} (${t.reason})`),
    '',
    `## Visual diff: ${r.diffs.filter((d) => d.status === 'changed').length} changed`,
    '',
    ...r.diffs.map(
      (d) =>
        `- ${d.name}: ${d.status}${d.ratio !== undefined ? ` (${(d.ratio * 100).toFixed(3)} %)` : ''}${d.note ? ` - ${d.note}` : ''}`,
    ),
    '',
  ];
  return L.join('\n');
}

/** @param {string} s */
const oneLine = (s) => s.replace(/\s+/g, ' ').slice(0, 300);
