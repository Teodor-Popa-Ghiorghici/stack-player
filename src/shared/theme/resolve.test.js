import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTheme, cssText, serializeTheme, diffTokens, freeId } from './resolve.js';
import { contrastWarnings, solid, PAIRS } from './contrast.js';
import { createHistory } from './history.js';
import { defaults, BY_NAME } from './tokens.js';
import { validateTheme, FORMAT } from './schema.js';
import { HFP } from '../palette/inks.js';

const base = { format: FORMAT, id: 't', name: 'T' };

test('an empty theme is the Holytron Rack: the face keeps HFP', () => {
  const r = resolveTheme(base);
  for (const [k, v] of Object.entries(HFP)) assert.equal(r.inks[k], v, k);
  assert.equal(r.album, 'full');
  assert.match(cssText(r), /--ui-bg: #000000;.*--size-text: 17px;.*--face-text-scale: 1.7;/);
});

test('theme tokens override defaults; inks are lower case', () => {
  const r = resolveTheme({ ...base, albumColour: 'off', tokens: { 'face.amber': '#FF0000', 'ui.bg': '#111' } });
  assert.equal(r.inks.amber, '#ff0000');
  assert.equal(r.tokens['ui.bg'], '#111');
  assert.equal(r.album, 'off');
});

test('serialize: canonical order, stable, valid', () => {
  const t = { textures: { metal: { blend: 'overlay', tint: '#808080', seed: 1, pattern: 'wood', kind: 'pattern' } },
    tokens: { 'ui.bg': '#000000', 'face.amber': '#ff0000' }, name: 'T', id: 't', format: FORMAT, albumColour: 'off' };
  const s = serializeTheme(t);
  assert.equal(s, serializeTheme(JSON.parse(s)));
  assert.ok(s.indexOf('face.amber') < s.indexOf('ui.bg'), 'tokens in TOKENS order');
  assert.ok(s.indexOf('"kind"') < s.indexOf('"pattern"') && s.indexOf('"tint"') < s.indexOf('"blend"'));
  assert.ok(s.endsWith('}\n'));
  assert.ok(validateTheme(s).ok);
});

test('diffTokens keeps only changes; freeId avoids taken ids', () => {
  assert.deepEqual(diffTokens({ ...defaults(), 'ui.bg': '#010101', 'ui.fg': '#FFFFFF' }), { 'ui.bg': '#010101' });
  assert.equal(freeId('studio-dark', new Set(['studio-dark', 'studio-dark-2'])), 'studio-dark-3');
  assert.equal(freeId('My Theme!', new Set()), 'my-theme');
});

test('contrast: pairs exist; a bad pair is warned, worst first', () => {
  for (const [a, b] of PAIRS) assert.ok(BY_NAME.has(a) && BY_NAME.has(b), `${a} / ${b}`);
  const w = contrastWarnings({ ...defaults(), 'ui.text': '#222222', 'ui.textDim': '#303030' });
  assert.equal(w[0].fg, 'ui.text');
  assert.ok(w.some((x) => x.fg === 'ui.textDim'));
  assert.ok(w[0].ratio < 1.2);
  assert.equal(solid('#abc'), '#aabbcc');
  assert.equal(solid('#ffffff80', '#000000'), '#808080');
});

test('history: undo, redo, folding a drag into one step', () => {
  const h = createHistory(0);
  h.push(1, 'a'); h.push(2, 'a'); h.push(3, 'b');
  assert.equal(h.get(), 3);
  assert.ok(h.undo()); assert.equal(h.get(), 2);
  assert.ok(h.undo()); assert.equal(h.get(), 0);
  assert.equal(h.undo(), false);
  assert.ok(h.redo()); assert.equal(h.get(), 2);
  h.push(9); assert.equal(h.canRedo(), false);
});
