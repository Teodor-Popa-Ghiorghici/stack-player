import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, build, relative, normalize } from './m3u8.js';

test('normalize: slashes, dots, UNC and drive roots', () => {
  assert.equal(normalize('C:\\Music\\.\\a\\..\\b.flac'), 'C:/Music/b.flac');
  assert.equal(normalize('/home/me/../you/x.mp3'), '/home/you/x.mp3');
  assert.equal(normalize('\\\\nas\\share\\x\\..\\y.flac'), '//nas/share/y.flac');
  assert.equal(normalize('C:/..'), 'C:');
  assert.equal(normalize('../a'), '../a');
});

test('relative: below, beside, above, other drive', () => {
  assert.equal(relative('/m/Lists', '/m/Lists/a.flac'), 'a.flac');
  assert.equal(relative('/m/Lists', '/m/Artist/Album/01 Café.flac'), '../Artist/Album/01 Café.flac');
  assert.equal(relative('C:\\Music\\Lists', 'c:/music/Rock/x.mp3'), '../Rock/x.mp3', 'drive and folders compare without case on Windows');
  assert.equal(relative('C:/Music', 'D:/Other/x.mp3'), 'D:/Other/x.mp3');
  assert.equal(relative('//nas/a/Lists', '//nas/a/Music/x.mp3'), '../Music/x.mp3');
  assert.equal(relative('//nas/a/Lists', '//nas/b/x.mp3'), '//nas/b/x.mp3', 'another share has no relative path');
  assert.equal(relative('/', '/x.mp3'), 'x.mp3');
});

const TRACKS = [
  { path: '/home/teo/Music/Żółw/夜明け/01 Straße.flac', artist: 'Żółw', title: 'Straße', duration: 241.4 },
  { path: '/home/teo/Music/Señal/02 사랑 - Echo.mp3', artist: 'Señal', title: '사랑, Echo', duration: 180 },
  { path: '/mnt/usb/Other.ogg', title: 'Other' },
];

test('round trip on a POSIX folder: relative paths, non-ASCII names, titles', () => {
  const text = build(TRACKS, '/home/teo/Music/Lists', { name: 'Ölmez mix' });
  assert.equal(text, [
    '#EXTM3U', '#PLAYLIST:Ölmez mix',
    '#EXTINF:241,Żółw - Straße', '../Żółw/夜明け/01 Straße.flac',
    '#EXTINF:180,Señal - 사랑, Echo', '../Señal/02 사랑 - Echo.mp3',
    '#EXTINF:-1,Other', '../../../../mnt/usb/Other.ogg', '',
  ].join('\n'));
  const back = parse(text, '/home/teo/Music/Lists');
  assert.equal(back.name, 'Ölmez mix');
  assert.deepEqual(back.entries.map((e) => e.path), TRACKS.map((t) => t.path));
  assert.deepEqual(back.entries[1], { path: TRACKS[1].path, artist: 'Señal', title: '사랑, Echo', duration: 180 });
});

test('round trip on a Windows folder: backslashes and CRLF', () => {
  const win = [{ path: 'D:/Música/Ølstue/01 Ça va.flac', title: 'Ça va' }, { path: 'E:/x.mp3' }];
  const text = build(win, 'D:\\Música\\Listas');
  assert.ok(text.includes('..\\Ølstue\\01 Ça va.flac\r\n'));
  assert.ok(text.includes('\r\nE:\\x.mp3\r\n'));
  assert.deepEqual(parse(text, 'D:\\Música\\Listas').entries.map((e) => e.path), ['D:/Música/Ølstue/01 Ça va.flac', 'E:/x.mp3']);
});

test('reads what other players write: BOM, bare paths, file URLs, streams skipped', () => {
  const text = '\uFEFF#EXTM3U\r\nA\\b.mp3\r\n# a comment\r\nfile:///C:/M%C3%BAsica/c.flac\r\nfile:///home/x/d%20e.ogg\r\nhttp://radio.example/stream\r\n\r\n/abs/f.wav\r\n';
  const r = parse(text, 'C:/Lists');
  assert.deepEqual(r.entries.map((e) => e.path), ['C:/Lists/A/b.mp3', 'C:/Música/c.flac', '/home/x/d e.ogg', '/abs/f.wav']);
  assert.equal(r.skipped, 1);
  assert.equal(r.name, null);
});
