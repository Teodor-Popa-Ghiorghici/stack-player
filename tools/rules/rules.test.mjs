import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFile } from './rules.mjs';

const rules = (/** @type {string} */ rel, /** @type {string} */ text) =>
  checkFile(rel, text).map((f) => `${f.rule}:${f.level}`);

test('max lines', () => {
  assert.deepEqual(rules('src/a.js', 'x\n'.repeat(300)), ['max-lines:error']);
  assert.deepEqual(rules('src/a.js', 'x\n'.repeat(299)), []);
  assert.deepEqual(rules('docs/a.md', 'x\n'.repeat(900)), []);
});

test('no network URLs in app code, names allowed', () => {
  assert.deepEqual(rules('src/x.js', "fetch('https://api.example.com/x')"), ['no-network:error']);
  assert.deepEqual(rules('electron/x.js', "const NS = 'http://www.w3.org/2000/svg'"), []);
  assert.deepEqual(rules('tools/x.mjs', "fetch('https://example.com')"), []);
});

test('imports stay inside the repo', () => {
  assert.deepEqual(rules('src/a/b.js', "import x from '../../../outside.js'"), [
    'no-outside-imports:error',
  ]);
  assert.deepEqual(rules('src/a/b.js', "import x from '/etc/x.js'"), ['no-outside-imports:error']);
  assert.deepEqual(rules('src/a/b.js', "import x from '../../tools/y.mjs'"), []);
  assert.deepEqual(rules('src/a/b.js', "import { join } from 'node:path'"), []);
});

test('renderer warnings: hard-coded text and fat handlers', () => {
  /* B14 (G4): the string rule is an error now */
  assert.deepEqual(rules('src/renderer/x.js', "el.textContent = 'Play now'"), [
    'no-hardcoded-strings:error',
  ]);
  assert.deepEqual(rules('src/renderer/x.js', "el.textContent = t('player:play')"), []);
  assert.deepEqual(rules('src/renderer/x.js', "b.setAttribute('aria-label', 'Next')"), [
    'no-hardcoded-strings:error',
  ]);
  assert.deepEqual(
    rules(
      'src/renderer/x.js',
      "b.addEventListener('click', () => ctx.commands.run('player.next'));",
    ),
    [],
  );
  assert.deepEqual(
    rules(
      'src/renderer/x.js',
      "b.addEventListener('click', () => {\n  audio.play();\n  x = 2;\n});",
    ),
    ['handlers-call-commands:warn'],
  );
});

test('B11: handlers in face/, keys/, palette/ are errors; one-liners, bookkeeping, ui-only', () => {
  const fat = "b.addEventListener('click', () => setTab('player'));";
  assert.deepEqual(rules('src/renderer/x.js', fat), ['handlers-call-commands:warn']);
  assert.deepEqual(rules('src/renderer/face/x.js', fat), ['handlers-call-commands:error']);
  assert.deepEqual(rules('src/renderer/keys/x.js', "d.addEventListener('mousedown', (ev) => { S.x = 1; });"), [
    'handlers-call-commands:error',
  ]);
  assert.deepEqual(rules('src/renderer/palette/x.js', "s.addEventListener('mousedown', (ev) => ev.stopPropagation());"), []);
  assert.deepEqual(rules('src/renderer/face/x.js', "/* ui-only: focus */\nw.addEventListener('mousedown', () => cv.focus());"), []);
  assert.deepEqual(
    rules(
      'src/renderer/face/x.js',
      "cv.addEventListener('wheel', (ev) => {\n  const c = G.wheel(ev);\n  if (c) ev.preventDefault();\n  if (c) X.commands.run(c.id, c.args);\n}, WHEEL);",
    ),
    [],
  );
  assert.deepEqual(
    rules('src/renderer/face/x.js', "cv.addEventListener('drop', (e) => {\n  const c = 1;\n  S.y = c;\n  commands.run('a.b');\n});"),
    ['handlers-call-commands:error'],
  );
});

test('B14: the string rule is an error across src/renderer/: DOM, canvas, notes, caps words', () => {
  const r = (/** @type {string} */ src) => rules('src/renderer/library/x.js', src);
  assert.deepEqual(r("b.textContent = 'Play';"), ['no-hardcoded-strings:error']);
  assert.deepEqual(r("TXT('NO DISC', x, y, c, 7);"), ['no-hardcoded-strings:error']);
  assert.deepEqual(r("g.fillText('Hello', 0, 0);"), ['no-hardcoded-strings:error']);
  assert.deepEqual(r("say('EQ FLAT.');"), ['no-hardcoded-strings:error']);
  assert.deepEqual(r("const SORTS = ['SHELF', 'TITLE'];"), ['no-hardcoded-strings:error']);
  assert.deepEqual(r("sel.appendChild(new Option('Artist', 'artist'));"), ['no-hardcoded-strings:error']);
  assert.deepEqual(r("say('face:note.eqFlat');"), [], 'a key is fine');
  assert.deepEqual(r("b.textContent = t('face:chin.load');"), []);
  assert.deepEqual(r("if (a.tagName === 'INPUT') return;"), [], 'tag names are not words');
  assert.deepEqual(r("str(0, 'RIFF'); // i18n-ok: a header"), []);
  assert.deepEqual(rules('src/renderer/engine/legacy/x.js', "const ROOMS = ['DRY', 'HALL'];"), [], 'the engine draws nothing');
});
