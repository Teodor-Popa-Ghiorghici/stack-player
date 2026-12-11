import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, format, argNames, duration } from './icu.js';

const f = (src, p = {}, lang = 'en') => format(parse(src), p, lang);

test('arguments, numbers, durations', () => {
  assert.equal(f('Hello {name}', { name: 'Teo' }), 'Hello Teo');
  assert.equal(f('{n} plays', { n: 12345 }), '12,345 plays');
  assert.equal(f('{n} plays', { n: 12345 }, 'ro'), '12.345 plays');
  assert.equal(f('{p, number, percent}', { p: 0.25 }), '25%');
  assert.equal(f('{x, number, integer}', { x: 2.6 }), '3');
  assert.equal(f('{x, number, ::.0}', { x: 2 }), '2.0');
  assert.equal(f('{s, duration}', { s: 185 }), '3:05');
  assert.equal(f('{s, duration}', { s: 3725 }), '1:02:05');
  assert.equal(duration(-1), '0:00');
  assert.equal(f('left {gone}', {}), 'left {gone}', 'a missing param stays visible');
});

test('plural with #, =N, offset; Romanian one/few/other', () => {
  const m = '{count, plural, =0 {no tracks} one {# track} other {# tracks}}';
  assert.equal(f(m, { count: 0 }), 'no tracks');
  assert.equal(f(m, { count: 1 }), '1 track');
  assert.equal(f(m, { count: 1500 }), '1,500 tracks');
  const ro = '{count, plural, one {# piesă} few {# piese} other {# de piese}}';
  assert.equal(f(ro, { count: 1 }, 'ro'), '1 piesă');
  assert.equal(f(ro, { count: 3 }, 'ro'), '3 piese');
  assert.equal(f(ro, { count: 20 }, 'ro'), '20 de piese');
  const off = '{n, plural, offset:1 =0 {nobody} =1 {{who}} one {{who} and # other} other {{who} and # others}}';
  assert.equal(f(off, { n: 1, who: 'Ana' }), 'Ana');
  assert.equal(f(off, { n: 3, who: 'Ana' }), 'Ana and 2 others');
  assert.equal(f('{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}', { n: 22 }), '22nd');
});

test('select, nesting and quoting', () => {
  const m = '{state, select, on {{what} ON} off {{what} OFF} other {{what}}}';
  assert.equal(f(m, { state: 'on', what: 'LOUDNESS' }), 'LOUDNESS ON');
  assert.equal(f(m, { state: 'x', what: 'LOUDNESS' }), 'LOUDNESS');
  assert.equal(f("don't stop"), "don't stop");
  assert.equal(f("'{literal}' and ''"), "{literal} and '");
  assert.equal(f("{n, plural, other {'#' is #}}", { n: 4 }), '# is 4');
  assert.equal(f('# outside a plural'), '# outside a plural');
});

test('bad messages fail loudly at parse', () => {
  for (const bad of ['{', '{a', 'x}', '{n, plural, one {x}}', '{n, wat}', '{n, select, a x}'])
    assert.throws(() => parse(bad), SyntaxError, bad);
});

test('argNames lists every argument, nested too', () => {
  assert.deepEqual(argNames(parse('{a} {n, plural, other {{b} #}} {c, select, x {{d}} other {}}')), ['a', 'b', 'c', 'd', 'n']);
});
