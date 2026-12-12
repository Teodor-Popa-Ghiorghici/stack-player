import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickProfile, albumKey, genreKey, newId, dropProfile } from './pick.js';

const cfg = {
  profile: 'room',
  profiles: { room: {}, hp: {}, jazz: {}, kob: {} },
  devices: { usb1: 'hp', gone: 'missing' },
  albums: { 'miles davis\u0001kind of blue': 'kob' },
  genres: { jazz: 'jazz' },
};

test('album beats genre beats device beats default', () => {
  const t = { album: 'Kind of Blue', albumArtist: 'Miles Davis', genre: 'Jazz' };
  assert.deepEqual(pickProfile(cfg, { device: 'usb1', track: t }), { id: 'kob', why: 'album' });
  assert.deepEqual(pickProfile(cfg, { device: 'usb1', track: { ...t, album: 'Other' } }), { id: 'jazz', why: 'genre' });
  assert.deepEqual(pickProfile(cfg, { device: 'usb1', track: { album: 'Other', genre: 'Rock' } }), { id: 'hp', why: 'device' });
  assert.deepEqual(pickProfile(cfg, { device: 'speakers', track: null }), { id: 'room', why: 'default' });
});

test('a pin to a deleted profile is skipped; flat can be pinned', () => {
  assert.deepEqual(pickProfile(cfg, { device: 'gone', track: null }), { id: 'room', why: 'default' });
  assert.deepEqual(pickProfile({ ...cfg, devices: { usb1: '' } }, { device: 'usb1', track: null }), { id: '', why: 'device' });
  assert.deepEqual(pickProfile({ ...cfg, profile: 'nope' }, { device: '', track: null }), { id: '', why: 'default' });
});

test('keys: album artist falls back to artist; first genre of a list', () => {
  assert.equal(albumKey({ album: ' A ', artist: 'B' }), 'b\u0001a');
  assert.equal(albumKey({ artist: 'B' }), '');
  assert.equal(genreKey({ genre: 'Jazz; Bebop' }), 'jazz');
  assert.equal(genreKey({ genre: 'Rock/Pop' }), 'rock');
  assert.equal(genreKey(null), '');
});

test('new ids are unique; dropping a profile clears its pins', () => {
  assert.equal(newId('HD 600 (AutoEq)', {}), 'hd-600-autoeq');
  assert.equal(newId('hp', cfg.profiles), 'hp-2');
  assert.equal(newId('???', {}), 'profile');
  const c = dropProfile({ ...cfg, profile: 'jazz' }, 'jazz');
  assert.equal(c.profile, '');
  assert.ok(!('jazz' in c.profiles));
  assert.deepEqual(c.genres, {});
  assert.deepEqual(c.devices, cfg.devices);
});
