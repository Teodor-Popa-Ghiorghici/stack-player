import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMessages, formsToIcu } from './messages.js';
import { accent } from './pseudo.js';
import { dirOf, pickLanguage, listLanguages } from './languages.js';

test('en-XA: accented, bracketed, at least 40 % longer, arguments kept', () => {
  const m = createMessages();
  const out = m.format('en-XA', 'Play the album {name}', { name: 'Kind of Blue' });
  assert.match(out, /^\[Ƥĺáý ţĥé áĺƀúɱ Kind of Blue ~+\]$/);
  const plain = 'Play the album '.length;
  assert.ok(out.length - 'Kind of Blue'.length >= plain * 1.4, out);
  assert.equal(m.format('en-XA', '{n, plural, one {# disc} other {# discs}}', { n: 2 }).replace(/ ~+\]$/, ']'), '[2 ďíšçš]');
  assert.doesNotMatch(accent('The quick brown fox jumps over the lazy dog'), /[A-Za-z]/);
});

test('ar-XB: words wrapped in right-to-left overrides; direction', () => {
  const m = createMessages();
  assert.equal(m.format('ar-XB', 'Stop {n}', { n: 1 }), '‮Stop ‬1');
  assert.equal(dirOf('ar-XB'), 'rtl');
  assert.equal(dirOf('he-IL'), 'rtl');
  assert.equal(dirOf('ro'), 'ltr');
});

test('a broken message is shown as written and reported', () => {
  const errs = [];
  const m = createMessages({ onError: (s) => errs.push(s) });
  assert.equal(m.format('en', 'oops {'), 'oops {');
  assert.deepEqual(errs, ['oops {']);
});

test('language choice falls back by base and hides pseudo-locales', () => {
  assert.equal(pickLanguage('ro-RO'), 'ro');
  assert.equal(pickLanguage('de'), 'en');
  assert.equal(pickLanguage('en-XA'), 'en');
  assert.equal(pickLanguage('en-XA', { pseudo: true }), 'en-XA');
  assert.deepEqual(listLanguages().map((l) => l.code), ['en', 'ro']);
});

test('B00 plural objects become ICU', () => {
  assert.equal(formsToIcu({ one: '{count} x', other: '{count} xs', 0: 'none' }), '{count, plural, =0 {none} one {{count} x} other {{count} xs}}');
});
