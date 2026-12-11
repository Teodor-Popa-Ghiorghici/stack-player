/* The observe harness on the real app (B03 acceptance): a planted console.error fails the
   run, a known.json entry tolerates it, and a visual change against a baseline fails. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'stack-observe-'));

/** @param {string} name @param {object[]} steps */
function scenario(name, steps) {
  const f = join(tmp, `${name}.json`);
  writeFileSync(f, JSON.stringify({ name, steps }));
  return f;
}

/** @param {string[]} args */
function observe(args) {
  const out = join(tmp, `run-${Math.random().toString(36).slice(2)}`);
  const r = spawnSync(process.execPath, ['tools/observe/run.mjs', ...args, '--out', out], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 120000,
  });
  const report = existsSync(join(out, 'report.md'))
    ? readFileSync(join(out, 'report.md'), 'utf8')
    : '';
  return { code: r.status, out, report, stderr: r.stderr };
}

test('a planted console.error fails the run; known.json makes it pass', () => {
  const sc = scenario('planted', [
    { evaluate: "console.error('observe-planted-error 42')" },
    { sleep: 100 },
    { screenshot: 'home' },
  ]);
  const bad = observe([sc, '--no-sheet']);
  assert.equal(bad.code, 1, bad.report + bad.stderr);
  assert.match(bad.report, /Console errors: 1/);
  assert.match(bad.report, /observe-planted-error 42/);
  assert.ok(existsSync(join(bad.out, 'console.jsonl')));
  assert.match(readFileSync(join(bad.out, 'console.jsonl'), 'utf8'), /observe-planted-error/);

  const known = join(tmp, 'known.json');
  /* keep the repo's own entries so only the planted error changes between the runs */
  const repoKnown = JSON.parse(readFileSync(join(ROOT, 'tools', 'observe', 'known.json'), 'utf8'));
  writeFileSync(
    known,
    JSON.stringify([
      ...repoKnown,
      { pattern: 'observe-planted-error', reason: 'planted by the B03 spec' },
    ]),
  );
  const ok = observe([sc, '--no-sheet', '--known', known]);
  assert.equal(ok.code, 0, ok.report + ok.stderr);
  assert.match(ok.report, /observe-planted-error 42 \(planted by the B03 spec\)/);
});

test('tour writes a contact sheet; a changed screen fails the baseline diff', () => {
  const baselines = join(tmp, 'baselines');
  const first = observe(['tour', '--baselines', baselines, '--update-baselines']);
  assert.equal(first.code, 0, first.report + first.stderr);
  assert.ok(existsSync(join(first.out, 'contact-sheet.png')), 'contact sheet');
  assert.match(first.report, /home: updated/);
  for (const f of ['home.png', 'main.log', 'ipc.jsonl', 'console.jsonl', 'perf.json'])
    assert.ok(existsSync(join(first.out, f)), f);
  assert.ok(JSON.parse(readFileSync(join(first.out, 'perf.json'), 'utf8')).launchToReadyMs > 0);

  const same = observe(['tour', '--baselines', baselines, '--no-sheet']);
  assert.equal(same.code, 0, same.report + same.stderr);
  assert.match(same.report, /home: same/);

  const sc = scenario('tour', [
    {
      /* an overlay, since the app's own UI covers the body */
      evaluate:
        "(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:300px;background:#f0f;z-index:2147483647'; document.body.append(d); })()",
    },
    { sleep: 100 },
    { screenshot: 'home' },
  ]);
  const changed = observe([sc, '--baselines', baselines]);
  assert.equal(changed.code, 1, changed.report);
  assert.match(changed.report, /home: changed/);
  assert.ok(existsSync(join(changed.out, 'diff', 'home.png')), 'diff image');
});
