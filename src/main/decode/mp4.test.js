import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trimFromMoov, parseItunSmpb } from './mp4.js';

/** @param {string} type @param {...Buffer} kids */
const box = (type, ...kids) => {
  const body = Buffer.concat(kids);
  const h = Buffer.alloc(8);
  h.writeUInt32BE(8 + body.length);
  h.write(type, 4, 'latin1');
  return Buffer.concat([h, body]);
};
const u32 = (/** @type {number[]} */ ...n) => {
  const b = Buffer.alloc(4 * n.length);
  n.forEach((x, i) => b.writeInt32BE(x, i * 4));
  return b;
};
/** version-0 full boxes */
const mvhd = (ts) => box('mvhd', u32(0, 0, 0, ts, 0));
const mdhd = (ts, dur) => box('mdhd', u32(0, 0, 0, ts, dur));
const hdlr = (h) => box('hdlr', u32(0, 0), Buffer.from(h, 'latin1'), Buffer.alloc(12));
const elst = (seg, media) => box('elst', u32(0, 1, seg, media, 0x10000));
const trak = (h, ts, dur, edit) =>
  box('trak', ...(edit ? [box('edts', elst(...edit))] : []), box('mdia', mdhd(ts, dur), hdlr(h)));
const smpb = (s) =>
  box('udta', box('meta', u32(0), box('ilst', box('----', box('mean', u32(0), Buffer.from('com.apple.iTunes')), box('name', u32(0), Buffer.from('iTunSMPB')), box('data', u32(1, 0), Buffer.from(s))))));

test('AAC: media duration minus the edit list delay (the L2 fixtures)', () => {
  /* fixtures/gapless/aac/03.m4a: mdhd 441371 at 44100, elst 9985 ms from 1024 */
  const m = box('moov', mvhd(1000), trak('soun', 44100, 441371, [9985, 1024]));
  assert.deepEqual(trimFromMoov(m), { timescale: 44100, frames: 440347, skip: 0 });
});

test('a much shorter edit wins; the audio track is found after a video track', () => {
  const m = box('moov', mvhd(1000), trak('vide', 600, 6000, [1000, 0]), trak('soun', 48000, 480000, [5000, 0]));
  assert.deepEqual(trimFromMoov(m), { timescale: 48000, frames: 240000, skip: 0 });
});

test('iTunSMPB gives the count; priming not skipped by an edit list is dropped by us', () => {
  const tagText = ' 00000000 00000840 000001CA 00000000000AC44D 00000000 00000000';
  const noEdit = box('moov', mvhd(44100), trak('soun', 44100, 709632), smpb(tagText));
  assert.deepEqual(trimFromMoov(noEdit), { timescale: 44100, frames: 0xac44d, skip: 0x840 });
  const edited = box('moov', mvhd(44100), trak('soun', 44100, 709632, [705613, 0x840]), smpb(tagText));
  assert.deepEqual(trimFromMoov(edited), { timescale: 44100, frames: 0xac44d, skip: 0 });
  assert.equal(parseItunSmpb('junk'), null);
});

test('no edit list and no tag: nothing to trim', () => {
  assert.equal(trimFromMoov(box('moov', mvhd(1000), trak('soun', 44100, 1000))), null);
});
