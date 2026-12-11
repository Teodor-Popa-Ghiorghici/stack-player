import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync, deflateRawSync } from 'node:zlib';
import { writeZip, readZip, crc32 } from './zip.js';
import { unpackTheme, packTheme, imageType, PACK_LIMITS } from './pack.js';
import { serializeTheme } from './resolve.js';
import { FORMAT } from './schema.js';

const enc = new TextEncoder();
const inflate = (raw, size) => new Uint8Array(inflateRawSync(raw, { maxOutputLength: size }));
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const theme = { format: FORMAT, id: 'felt', name: 'Felt', textures: { panel: { kind: 'image', src: 'images/felt.png' } } };
const json = enc.encode(serializeTheme(theme));
const codes = (r) => (r.ok ? [] : r.errors.map((e) => `${e.code}@${e.path}`));

test('zip: crc32, stored round trip, deterministic bytes', () => {
  assert.equal(crc32(enc.encode('123456789')), 0xcbf43926);
  const a = writeZip([{ name: 'a.txt', bytes: enc.encode('hello') }, { name: 'b/c.bin', bytes: new Uint8Array([1, 2, 3]) }]);
  assert.deepEqual(writeZip([{ name: 'a.txt', bytes: enc.encode('hello') }, { name: 'b/c.bin', bytes: new Uint8Array([1, 2, 3]) }]), a);
  const back = readZip(a, { inflate });
  assert.deepEqual(back.map((e) => e.name), ['a.txt', 'b/c.bin']);
  assert.equal(new TextDecoder().decode(back[0].bytes), 'hello');
});

test('zip: deflate entries are read through the given inflate', () => {
  const json = enc.encode(serializeTheme({ format: FORMAT, id: 'plain', name: 'Plain' }));
  const z = writeZip([{ name: 'theme.json', bytes: json }]);
  /* rewrite the one entry as deflate by hand: method 8, compressed body */
  const body = new Uint8Array(deflateRawSync(json));
  const dv = new DataView(z.buffer);
  const n = 'theme.json'.length;
  const local = new Uint8Array(30 + n), central = z.slice(30 + n + json.length, z.length - 22), end = z.slice(z.length - 22);
  local.set(z.subarray(0, 30 + n));
  const lv = new DataView(local.buffer); lv.setUint16(8, 8, true); lv.setUint32(18, body.length, true);
  const cv = new DataView(central.buffer); cv.setUint16(10, 8, true); cv.setUint32(20, body.length, true);
  const ev = new DataView(end.buffer); ev.setUint32(16, local.length + body.length, true);
  const out = new Uint8Array(local.length + body.length + central.length + end.length);
  out.set(local); out.set(body, local.length); out.set(central, local.length + body.length); out.set(end, out.length - 22);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  const r = unpackTheme(out, { inflate });
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.json, json);
});

test('pack: export then import gives back the same theme.json and the same file', () => {
  const file = packTheme(json, { 'images/felt.png': PNG });
  const r = unpackTheme(file, { inflate });
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.json, json);
  assert.deepEqual(Object.keys(r.images), ['images/felt.png']);
  assert.deepEqual(packTheme(r.json, r.images), file);
});

test('pack: scripts, strangers, fake pictures, missing theme.json, not a zip', () => {
  assert.deepEqual(codes(unpackTheme(packTheme(json, { 'images/felt.png': PNG, 'images/run.js': enc.encode('x') }), { inflate })), ['script-file@images/run.js']);
  assert.deepEqual(codes(unpackTheme(writeZip([{ name: 'theme.json', bytes: json }, { name: 'index.html', bytes: enc.encode('<p>') }]), { inflate })), ['script-file@index.html']);
  assert.deepEqual(codes(unpackTheme(writeZip([{ name: 'theme.json', bytes: json }, { name: 'notes.txt', bytes: enc.encode('x') }]), { inflate })), ['unexpected-file@notes.txt']);
  assert.deepEqual(codes(unpackTheme(packTheme(json, { 'images/felt.png': enc.encode('not a png') }), { inflate })), ['image-type@images/felt.png']);
  assert.deepEqual(codes(unpackTheme(packTheme(json), { inflate })), ['image-missing@textures.panel.src']);
  assert.deepEqual(codes(unpackTheme(writeZip([{ name: 'images/felt.png', bytes: PNG }]), { inflate })), ['no-theme-json@']);
  assert.deepEqual(codes(unpackTheme(enc.encode('hello'), { inflate })), ['zip-not-zip@']);
  assert.deepEqual(codes(unpackTheme(new Uint8Array(PACK_LIMITS.file + 1), { inflate })), ['too-large@']);
  const url = enc.encode(JSON.stringify({ format: FORMAT, id: 'x', name: 'x', description: 'see www.example.org' }));
  assert.deepEqual(codes(unpackTheme(packTheme(url), { inflate })), ['url@description']);
});

test('pack: a picture over the limit is refused from the directory, before inflating', () => {
  const big = new Uint8Array(PACK_LIMITS.image + 1); big.set(PNG);
  let called = false;
  const r = unpackTheme(packTheme(json, { 'images/felt.png': big }), { inflate: () => { called = true; return new Uint8Array(); } });
  assert.deepEqual(codes(r), ['zip-entry-too-large@images/felt.png']);
  assert.equal(called, false);
});

test('imageType reads the bytes', () => {
  assert.equal(imageType(PNG), 'png');
  assert.equal(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
  assert.equal(imageType(enc.encode('RIFF....WEBPVP8 ')), 'webp');
  assert.equal(imageType(enc.encode('<svg>')), '');
});
