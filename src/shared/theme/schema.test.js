import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTheme, FORMAT } from './schema.js';
import { TOKENS, cssVar, defaults } from './tokens.js';

const base = { format: FORMAT, id: 'my-theme', name: 'Mine' };
const codes = (v, o) => { const r = validateTheme(v, o); return r.ok ? [] : r.errors.map((e) => `${e.code}@${e.path}`); };

test('tokens: about sixty, unique, with valid defaults', () => {
  assert.ok(TOKENS.length >= 55 && TOKENS.length <= 70, `${TOKENS.length} tokens`);
  assert.equal(new Set(TOKENS.map((t) => t.name)).size, TOKENS.length);
  assert.deepEqual(codes({ ...base, tokens: defaults() }), []);
  assert.equal(cssVar('ui.textDim'), '--ui-text-dim');
  assert.equal(cssVar('face.lcdOn'), '--face-lcd-on');
});

test('a minimal theme and a full one pass', () => {
  assert.deepEqual(codes(base), []);
  assert.deepEqual(codes(JSON.stringify({ ...base, albumColour: 'accents', author: 'Teo',
    tokens: { 'ui.bg': '#123', 'ui.scrim': '#00000080', 'face.amber': '#ff0000', 'font.ui': '"VT323", monospace', 'size.text': 18 },
    textures: {
      metal: { kind: 'pattern', pattern: 'brushed', seed: 3, tint: '#808080', opacity: 0.3, blend: 'overlay' },
      window: { kind: 'gradient', angle: 90, stops: [['#000', 0], ['#ffffff80', 1]] },
      panel: { kind: 'image', src: 'images/felt.png', scale: 2 },
      chrome: { kind: 'color', color: '#202020' },
    } }), { images: ['images/felt.png'] }), []);
});

test('scripts and addresses are refused with their own message, anywhere', () => {
  assert.deepEqual(codes({ ...base, name: '<script>alert(1)</script>' }), ['script@name']);
  assert.deepEqual(codes({ ...base, description: 'javascript:void(0)' }), ['script@description']);
  assert.deepEqual(codes({ ...base, tokens: { 'font.ui': 'x; background: url(evil)' } }), ['url@tokens.font.ui']);
  const remote = 'ht' + 'tps://example.org/x.png';
  assert.deepEqual(codes({ ...base, textures: { panel: { kind: 'image', src: remote } } }), ['url@textures.panel.src']);
  assert.deepEqual(codes({ ...base, tokens: { 'ui.bg': 'data:image/png;base64,AA' } }), ['url@tokens.ui.bg']);
  assert.deepEqual(codes({ ...base, extra: { onload: 'x', 'onclick=': 'y' } }), ['script@extra.onclick=']);
  assert.deepEqual(codes({ ...base, author: '@import "x.css"' }), ['url@author']);
});

test('strict shapes: unknown keys, wrong types, ranges, lists', () => {
  assert.deepEqual(codes({ ...base, extra: 1 }), ['unknown-key@extra']);
  assert.deepEqual(codes({ ...base, format: 'other' }), ['format@format']);
  assert.deepEqual(codes({ ...base, id: 'Bad Id' }), ['id@id']);
  assert.deepEqual(codes({ ...base, name: '' }), ['type@name']);
  assert.deepEqual(codes({ ...base, name: 'x'.repeat(81) }), ['text@name']);
  assert.deepEqual(codes({ ...base, name: 'a‮b' }), ['text@name']);
  assert.deepEqual(codes({ ...base, tokens: { 'ui.nope': '#000' } }), ['unknown-key@tokens.ui.nope']);
  assert.deepEqual(codes({ ...base, tokens: { 'face.amber': '#ff000080' } }), ['colour@tokens.face.amber']);
  assert.deepEqual(codes({ ...base, tokens: { 'ui.bg': 'red' } }), ['colour@tokens.ui.bg']);
  assert.deepEqual(codes({ ...base, tokens: { 'size.text': 99 } }), ['range@tokens.size.text']);
  assert.deepEqual(codes({ ...base, tokens: { 'size.text': '17px' } }), ['type@tokens.size.text']);
  assert.deepEqual(codes({ ...base, tokens: { 'font.ui': 'a{b}' } }), ['font@tokens.font.ui']);
  assert.deepEqual(codes({ ...base, tokens: { 'font.ui': '"Foo' } }), ['font@tokens.font.ui']);
  assert.deepEqual(codes({ ...base, tokens: { 'font.ui': '"VT323", , mono' } }), ['font@tokens.font.ui']);
  assert.deepEqual(codes({ ...base, albumColour: 'loud' }), ['enum@albumColour']);
  assert.deepEqual(codes({ ...base, textures: { floor: { kind: 'color', color: '#000' } } }), ['unknown-key@textures.floor']);
  assert.deepEqual(codes({ ...base, textures: { metal: { kind: 'pattern', pattern: 'lava', seed: -1, tint: '#fff' } } }),
    ['enum@textures.metal.pattern', 'range@textures.metal.seed', 'colour@textures.metal.tint']);
  assert.deepEqual(codes({ ...base, textures: { panel: { kind: 'image', src: '../x.png' } } }), ['image@textures.panel.src']);
  assert.deepEqual(codes({ ...base, textures: { panel: { kind: 'image', src: 'images/x.png' } } }, { images: [] }), ['image-missing@textures.panel.src']);
  assert.deepEqual(codes({ ...base, textures: { panel: { kind: 'gradient', angle: 0, stops: [['#000', 0]] } } }), ['stops@textures.panel.stops']);
  assert.deepEqual(codes({ ...base, textures: { panel: { kind: 'color', color: '#000', opacity: 2, blend: 'xor' } } }),
    ['range@textures.panel.opacity', 'enum@textures.panel.blend']);
});

test('text input: bad JSON, too large, not an object', () => {
  assert.deepEqual(codes('{nope'), ['json@theme.json']);
  assert.deepEqual(codes(' '.repeat(70000)), ['too-large@theme.json']);
  assert.deepEqual(codes('[1]'), ['not-object@']);
});
