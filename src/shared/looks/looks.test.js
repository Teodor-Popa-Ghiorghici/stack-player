import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themeFor, isDay, isBirthday, nextSwitch, minutes } from './schedule.js';
import { fontCss, fontName } from './fonts.js';
import { readPledit, readViscolor, skinTheme } from './wsz.js';
import { validateTheme } from '../theme/schema.js';

const L = { mode: /** @type {const} */ ('off'), light: 'paper-light', dark: 'studio-dark', dayStart: '07:00', nightStart: '19:30', albums: { a1: 'glass' }, birthday: '', birthdayTheme: 'sixteen-colours' };
const has = () => true;

test('schedule: chosen, system, time of day, album rule, birthday first', () => {
  const noon = new Date(2026, 5, 15, 12);
  const night = new Date(2026, 5, 15, 22);
  assert.equal(themeFor(L, { now: noon, dark: true, chosen: 'x', has }).id, 'x');
  assert.equal(themeFor({ ...L, mode: 'system' }, { now: noon, dark: true, chosen: 'x', has }).id, 'studio-dark');
  assert.equal(themeFor({ ...L, mode: 'time' }, { now: noon, dark: true, chosen: 'x', has }).id, 'paper-light');
  assert.equal(themeFor({ ...L, mode: 'time' }, { now: night, dark: false, chosen: 'x', has }).id, 'studio-dark');
  assert.deepEqual(themeFor({ ...L, mode: 'time' }, { now: noon, dark: false, album: 'a1', chosen: 'x', has }), { id: 'glass', why: 'album' });
  assert.equal(themeFor({ ...L, birthday: '06-15' }, { now: noon, dark: false, album: 'a1', chosen: 'x', has }).why, 'birthday');
  assert.equal(themeFor({ ...L, mode: 'system' }, { now: noon, dark: true, chosen: 'x', has: (id) => id !== 'studio-dark' }).id, 'x', 'a missing theme falls back');
});

test('time helpers: wrap midnight, bad input, next switch', () => {
  assert.equal(isDay(new Date(2026, 0, 1, 2), '22:00', '06:00'), true);
  assert.equal(isDay(new Date(2026, 0, 1, 12), '22:00', '06:00'), false);
  assert.equal(minutes('25:00'), -1);
  assert.equal(nextSwitch(new Date(2026, 0, 1, 6, 59, 0), ['07:00', '19:30']), 60000);
  assert.equal(isBirthday(new Date(2027, 1, 28), '02-29'), true);
  assert.equal(isBirthday(new Date(2028, 1, 28), '02-29'), false);
});

test('fonts: names checked, css per role', () => {
  assert.equal(fontName('"Fira Sans"'), 'Fira Sans');
  assert.equal(fontName('x;}body{color:red'), '');
  assert.equal(fontCss({}), '');
  const css = fontCss({ ui: 'Inter', lyrics: 'Georgia', overlay: 'bad;' });
  assert.match(css, /--font-ui: "Inter"/);
  assert.match(css, /\.lyr[^{]*\{ font-family: "Georgia"/);
  assert.doesNotMatch(css, /overlay: "bad/);
});

test('wsz colours become a valid theme', () => {
  const pledit = readPledit('[Text]\r\nNormal=#00FF00\r\nCurrent=#FFFFFF\r\nNormalBG=#000000\r\nSelectedBG=#0000C6\r\nFont=Arial\r\n');
  assert.deepEqual(pledit, { normal: '#00ff00', current: '#ffffff', normalbg: '#000000', selectedbg: '#0000c6' });
  const vis = readViscolor(Array.from({ length: 24 }, (_, i) => `${i * 10},${255 - i * 10},40, // c${i}`).join('\n'));
  assert.equal(vis.length, 24);
  const th = skinTheme({ name: 'Base 2.91', pledit, vis }, 'wsz-base-2-91');
  const v = validateTheme(th);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
});
