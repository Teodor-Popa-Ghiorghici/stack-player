import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createI18n } from './i18n.js';

const FILES = {
  'en:app': {
    title: 'The Stack',
    hello: 'Hello {name}',
    tracks: { one: '{count} track', other: '{count} tracks' },
    deep: { a: { b: 'B' } },
  },
  'ro:app': {
    hello: 'Salut {name}',
    tracks: { one: '{count} piesă', few: '{count} piese', other: '{count} de piese' },
  },
};
const load = async (l, ns) => FILES[`${l}:${ns}`] || null;

test('params, nesting, plurals, fallback', async () => {
  const i = createI18n({ load });
  await i.load(['app']);
  assert.equal(i.t('app:hello', { name: 'Teo' }), 'Hello Teo');
  assert.equal(i.t('app:deep.a.b'), 'B');
  assert.equal(i.t('app:tracks', { count: 1 }), '1 track');
  assert.equal(i.t('app:tracks', { count: 1200 }), '1,200 tracks');
  await i.setLang('ro');
  assert.equal(i.t('app:hello', { name: 'Teo' }), 'Salut Teo');
  assert.equal(i.t('app:tracks', { count: 3 }), '3 piese');
  assert.equal(i.t('app:title'), 'The Stack', 'falls back to en');
});

test('missing keys return the key and report it', async () => {
  const i = createI18n({ load });
  const missing = [];
  i.events.on('missing', (e) => missing.push(e.key));
  await i.load(['app', 'nope']);
  assert.equal(i.t('app:zzz'), 'app:zzz');
  assert.equal(i.t('nokey'), 'nokey');
  assert.deepEqual(missing, ['app:zzz', 'nokey']);
});

test('personal label overlay wins', async () => {
  const i = createI18n({ load });
  await i.load(['app']);
  i.setOverlay({ 'app:title': 'My Rack' });
  assert.equal(i.t('app:title'), 'My Rack');
  assert.ok(i.has('app:title'));
});

test('B14: ICU messages, pseudo-locale, direction, original words, tracker', async () => {
  const files = {
    'en:app': { n: '{n, plural, =0 {none} one {# disc} other {# discs}}', title: 'The Stack', only: 'Only English' },
    'ro:app': { n: '{n, plural, =0 {niciunul} one {# disc} few {# discuri} other {# de discuri}}', title: 'The Stack' },
  };
  const i = createI18n({ load: async (l, ns) => files[`${l}:${ns}`] || null });
  await i.load(['app']);
  assert.equal(i.t('app:n', { n: 0 }), 'none');
  await i.setLang('ro');
  assert.equal(i.t('app:n', { n: 25 }), '25 de discuri');
  assert.equal(i.t('app:only'), 'Only English');
  await i.setLang('en-XA');
  assert.match(i.t('app:title'), /^\[Ţĥé Šţáçķ ~+\]$/);
  assert.equal(i.dir?.(), 'ltr');
  i.setOverlay({ 'app:title': 'My Rack' });
  assert.equal(i.t('app:title'), 'My Rack', 'the user\'s own words are never pseudo-transformed');
  assert.match(i.original?.('app:title') || '', /Šţáçķ/);
  const seen = [];
  i.setTracker?.((k, p, text) => seen.push([k, text]));
  i.t('app:title');
  assert.deepEqual(seen, [['app:title', 'My Rack']]);
  await i.setLang('ar-XB');
  assert.equal(i.dir?.(), 'rtl');
});
