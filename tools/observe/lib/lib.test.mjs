import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseObserveArgs } from './args.mjs';
import {
  stepKind,
  stepLabel,
  pickCommand,
  matchState,
  expandSteps,
  loadScenario,
} from './scenario.mjs';
import { checkKnown, splitErrors, uniq } from './known.mjs';
import { renderReport } from './report.mjs';

test('args: defaults, settings, size and errors', () => {
  const a = parseObserveArgs([
    'tour',
    '--set',
    'app.lang=de',
    '--set',
    'eq.on=true',
    '--size',
    '1920x1080',
  ]);
  assert.equal(a.scenario, 'tour');
  assert.deepEqual(a.set, { app: { lang: 'de' }, eq: { on: true } });
  assert.deepEqual(a.size, { width: 1920, height: 1080 });
  assert.equal(a.threshold, 0.001);
  assert.equal(a.sheet, true);
  assert.equal(parseObserveArgs(['x', '--no-sheet', '--update-baselines']).updateBaselines, true);
  assert.throws(() => parseObserveArgs([]), /usage/);
  assert.throws(() => parseObserveArgs(['x', '--size', 'big']), /size/);
  assert.throws(() => parseObserveArgs(['x', '--set', 'nodot']), /area.key/);
  assert.throws(() => parseObserveArgs(['x', '--threshold', '2']), /threshold/);
});

test('steps: kinds, labels, command candidates, state matching', () => {
  assert.equal(stepKind({ screenshot: 'home' }), 'screenshot');
  assert.throws(() => stepKind({ screenshot: 'a', click: 'b' }), /exactly one/);
  assert.throws(() => stepKind({}), /exactly one/);
  assert.equal(stepLabel({ command: ['a.b', 'c.d'] }), 'command a.b | c.d');
  assert.equal(stepLabel({ quit: true }), 'quit');
  assert.equal(stepLabel({ sleep: 5, label: 'pause' }), 'pause');
  assert.equal(pickCommand(['x.play', 'y.play'], ['y.play', 'x.play']), 'x.play');
  assert.equal(pickCommand('z', ['y']), null);
  const st = { engine: 'playing', pos: 3, a: { b: [1] } };
  assert.ok(matchState({ path: 'engine', equals: 'playing' }, st));
  assert.ok(!matchState({ path: 'engine', not: 'playing' }, st));
  assert.ok(matchState({ path: 'pos', gt: 2 }, st));
  assert.ok(!matchState({ path: 'missing.deep', gt: 0 }, st));
  assert.ok(matchState({ path: 'a.b', equals: [1] }, st));
  assert.ok(matchState((s) => s.pos === 3, st));
  assert.deepEqual(
    expandSteps(
      { name: 't', steps: ({ commandIds }) => commandIds.map((c) => ({ command: c })) },
      { commandIds: ['a.b'] },
    ),
    [{ command: 'a.b' }],
  );
  assert.throws(
    () => expandSteps({ name: 't', steps: [{ nope: 1 }] }, { commandIds: [] }),
    /exactly one/,
  );
});

test('scenarios shipped with the harness load and expand', async () => {
  for (const name of ['tour', 'smoke']) {
    const sc = await loadScenario(name);
    assert.equal(sc.name, name);
    const steps = expandSteps(sc, { commandIds: ['app.quit', 'view.library', 'dialog.settings'] });
    assert.ok(
      steps.some((s) => s.screenshot),
      `${name} takes screenshots`,
    );
  }
  const tour = expandSteps(await loadScenario('tour'), {
    commandIds: ['app.quit', 'view.library', 'dialog.settings'],
  });
  assert.ok(tour.some((s) => s.command === 'view.library'));
  assert.ok(tour.some((s) => s.command === 'dialog.settings'));
  assert.ok(!tour.some((s) => s.command === 'app.quit'));
});

test('known errors need reasons and match by substring or regex', () => {
  assert.throws(() => checkKnown({}), /list/);
  assert.throws(() => checkKnown([{ pattern: 'x' }]), /reason/);
  assert.throws(() => checkKnown([{ reason: 'long enough reason' }]), /pattern/);
  const k = checkKnown([
    { pattern: 'ResizeObserver loop', reason: 'Chromium noise, harmless' },
    { pattern: '^font \\d+', regex: true, reason: 'fonts arrive in B18' },
  ]);
  const r = splitErrors(['ResizeObserver loop limit exceeded', 'font 12 missing', 'boom'], k);
  assert.deepEqual(r.unknown, ['boom']);
  assert.equal(r.tolerated.length, 2);
  assert.deepEqual(uniq(['a ', 'a', '', 'b']), ['a', 'b']);
});

test('report leads with the verdict and lists every step', () => {
  const md = renderReport({
    scenario: 'smoke',
    platform: 'linux',
    pass: false,
    coldStartMs: 812,
    steps: [
      { n: 1, label: 'screenshot home', status: 'pass', ms: 40 },
      { n: 2, label: 'command player.play', status: 'skip', ms: 0, note: 'not registered' },
      { n: 3, label: 'click play', status: 'fail', ms: 5000, note: 'timeout' },
    ],
    errors: ['boom\nat x'],
    tolerated: [{ message: 'noise', reason: 'known noise' }],
    diffs: [{ name: 'home', status: 'changed', ratio: 0.05 }],
    sheet: 'contact-sheet.png',
  });
  assert.match(md.split('\n')[0], /smoke \(linux\) FAIL/);
  assert.match(md, / 2\. \[skip\] command player\.play \(0 ms\) - not registered/);
  assert.match(md, /- boom at x/);
  assert.match(md, /home: changed \(5\.000 %\)/);
  assert.match(md, /Launch to ready: 812 ms/);
});
