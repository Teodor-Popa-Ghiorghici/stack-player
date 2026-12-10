/* Pure rule checks over one file's text. check-rules.mjs walks the repo and calls these.
   Errors fail the build now; warnings become errors at gate G4 (STACK_RULES_STRICT=1). */
import { posix } from 'node:path';

export const MAX_LINES = 300;

/* URLs that are names, not network addresses */
const URL_OK = [/^https?:\/\/www\.w3\.org\//, /^https?:\/\/json-schema\.org\//];

/**
 * @typedef {{rule: string, line: number, msg: string, level: 'error' | 'warn'}} Finding
 */

/**
 * @param {string} rel   repo-relative path with forward slashes
 * @param {string} text
 * @returns {Finding[]}
 */
export function checkFile(rel, text) {
  /** @type {Finding[]} */
  const out = [];
  const lines = text.split('\n');
  const isCode = /\.(m?js|cjs)$/.test(rel);
  /* tests hold bad examples on purpose; only their length is checked */
  const isTest = /\.test\.m?js$/.test(rel);
  const inApp = /^(src|electron)\//.test(rel) && !isTest;

  if (/\.(m?js|cjs|css|html)$/.test(rel) && lines.length > MAX_LINES)
    out.push({
      rule: 'max-lines',
      line: MAX_LINES + 1,
      level: 'error',
      msg: `${lines.length} lines (max ${MAX_LINES}); split into siblings`,
    });

  lines.forEach((l, i) => {
    const line = i + 1;
    if (inApp) {
      for (const m of l.matchAll(/\bhttps?:\/\/[^\s'"`)<>]+/g)) {
        if (!URL_OK.some((r) => r.test(m[0])))
          out.push({
            rule: 'no-network',
            line,
            level: 'error',
            msg: `network URL ${m[0]} (the app is offline)`,
          });
      }
    }
    if (isCode && !isTest) {
      for (const m of l.matchAll(
        /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
      )) {
        const spec = m[1];
        if (spec.startsWith('/') || /^[A-Za-z]:[\\/]/.test(spec) || spec.startsWith('file:'))
          out.push({
            rule: 'no-outside-imports',
            line,
            level: 'error',
            msg: `absolute import "${spec}"`,
          });
        else if (spec.startsWith('.')) {
          const target = posix.normalize(posix.join(posix.dirname(rel), spec));
          if (target.startsWith('..'))
            out.push({
              rule: 'no-outside-imports',
              line,
              level: 'error',
              msg: `import "${spec}" leaves the repo`,
            });
        }
      }
    }
    if (rel.startsWith('src/renderer/') && isCode) {
      if (
        /\.(textContent|innerText|innerHTML|placeholder|title|ariaLabel)\s*=\s*(['"`])(?!\2)[^'"`]*[A-Za-z]{2}/.test(
          l,
        ) ||
        /setAttribute\(\s*['"](aria-label|title|placeholder|alt)['"]\s*,\s*['"`][^'"`]*[A-Za-z]{2}/.test(
          l,
        )
      )
        out.push({
          rule: 'no-hardcoded-strings',
          line,
          level: 'warn',
          msg: 'visible text must come from t()',
        });
    }
  });

  if (rel.startsWith('src/renderer/') && isCode) out.push(...checkHandlers(lines));
  return out;
}

/* A UI event handler should only translate the event into a command. Heuristic:
   the handler body (up to its closing line) may hold at most one statement besides
   commands.run(...) / ctx.commands.run(...) and event bookkeeping. */
/** @param {string[]} lines @returns {Finding[]} */
function checkHandlers(lines) {
  /** @type {Finding[]} */
  const out = [];
  lines.forEach((l, i) => {
    if (
      !/addEventListener\(\s*['"](click|keydown|keyup|input|change|pointerdown|pointerup|dblclick|wheel)['"]/.test(
        l,
      )
    )
      return;
    const body = [];
    let depth = 0;
    for (let j = i; j < Math.min(lines.length, i + 40); j++) {
      body.push(lines[j]);
      depth += (lines[j].match(/[({]/g) || []).length - (lines[j].match(/[)}]/g) || []).length;
      if (depth <= 0) break;
    }
    const text = body.join('\n');
    const stmts = text
      .split(/;|\n/)
      .map((s) => s.trim())
      .filter((s) => s && !/^[})\]]+[;,)]*$/.test(s));
    const noise = (/** @type {string} */ s) =>
      /addEventListener|commands\.run\(|preventDefault|stopPropagation|^\/[/*]/.test(s);
    if (!/commands\.run\(/.test(text) || stmts.filter((s) => !noise(s)).length > 1)
      out.push({
        rule: 'handlers-call-commands',
        line: i + 1,
        level: 'warn',
        msg: 'handler should only call commands.run(...)',
      });
  });
  return out;
}
