/* axe-core in the running app (B22), for the a11y e2e and the O1 tour. Injected through
   the debugger (page.evaluate), so the page's CSP is untouched. Only serious and critical
   violations count (B22's acceptance line); the rest are listed for the report. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/* runs in the page: the face's mirror (.a11y-mirror) is not where the pointer goes
   (pointer-events: none), so target-size is checked everywhere but there; the canvas
   controls' size is the face's design, reported by the a11y e2e */
const RUN = `(async (tags, fail) => {
  const w = window, opts = { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] };
  const r = await w.axe.run(document, { ...opts, rules: { 'target-size': { enabled: false } } });
  const sized = await w.axe.run({ include: [document], exclude: [['.a11y-mirror']] }, { runOnly: { type: 'rule', values: ['target-size'] }, resultTypes: ['violations'] });
  r.violations.push(...sized.violations);
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const out = {
    bad: bad.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map((n) => n.target.join(' ') + ' :: ' + String(n.failureSummary).split('\\n').slice(1, 3).join(' ').trim()) })),
    minor: r.violations.filter((v) => !bad.includes(v)).map((v) => v.id + ' (' + v.impact + ')'),
  };
  if (fail && out.bad.length) throw new Error('axe: ' + out.bad.map((b) => b.id + ' ' + b.nodes[0]).join('; '));
  return out;
})`;

/** A page expression that runs axe and resolves to {bad, minor}; with fail, rejects on any bad one. */
export const axeExpression = (fail = false) => `(() => { ${AXE_SOURCE}\n; return ${RUN}(${JSON.stringify(AXE_TAGS)}, ${fail}); })()`;

/**
 * @param {import('playwright').Page} page
 * @returns {Promise<{bad: {id: string, impact: string, help: string, nodes: string[]}[], minor: string[]}>}
 */
export const axe = (page) => page.evaluate(axeExpression());
