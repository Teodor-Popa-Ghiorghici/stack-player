#!/usr/bin/env node
/* Draws the placeholder app icon (three stacked bars on a dark tile) without any image
   library: `node build/make-icons.mjs` rewrites build/icon.png (electron-builder makes
   the .ico and Linux sizes from it) and electron/assets/icon.png (window and tray).
   B18/B24 may replace the art; keep the file names. */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** coverage of one pixel by a rounded rect, 4x4 supersampled */
function draw(size) {
  const px = Buffer.alloc(size * size * 4);
  const s = size / 256;
  const shapes = [
    { x: 8, y: 8, w: 240, h: 240, r: 52, c: [22, 20, 18] },
    { x: 48, y: 58, w: 160, h: 36, r: 10, c: [232, 168, 64] },
    { x: 48, y: 110, w: 160, h: 36, r: 10, c: [214, 140, 52] },
    { x: 48, y: 162, w: 160, h: 36, r: 10, c: [190, 112, 44] },
  ];
  const inside = (sh, x, y) => {
    const dx = Math.max(sh.x + sh.r - x, 0, x - (sh.x + sh.w - sh.r));
    const dy = Math.max(sh.y + sh.r - y, 0, y - (sh.y + sh.h - sh.r));
    return (
      x >= sh.x &&
      x <= sh.x + sh.w &&
      y >= sh.y &&
      y <= sh.y + sh.h &&
      dx * dx + dy * dy <= sh.r * sh.r
    );
  };
  for (let py = 0; py < size; py++)
    for (let pxl = 0; pxl < size; pxl++) {
      let [r, g, b, a] = [0, 0, 0, 0];
      for (const sh of shapes) {
        let cov = 0;
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++)
            if (inside(sh, (pxl + (i + 0.5) / 4) / s, (py + (j + 0.5) / 4) / s)) cov++;
        cov /= 16;
        if (!cov) continue;
        r = r * (1 - cov) + sh.c[0] * cov;
        g = g * (1 - cov) + sh.c[1] * cov;
        b = b * (1 - cov) + sh.c[2] * cov;
        a = a + cov * (1 - a);
      }
      const o = (py * size + pxl) * 4;
      px[o] = Math.round(r);
      px[o + 1] = Math.round(g);
      px[o + 2] = Math.round(b);
      px[o + 3] = Math.round(a * 255);
    }
  return png(size, px);
}

function png(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++)
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

writeFileSync(join(ROOT, 'build', 'icon.png'), draw(512));
writeFileSync(join(ROOT, 'electron', 'assets', 'icon.png'), draw(256));
writeFileSync(join(ROOT, 'electron', 'assets', 'tray.png'), draw(32));
console.log('icons written');
