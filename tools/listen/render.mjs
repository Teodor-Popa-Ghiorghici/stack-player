#!/usr/bin/env node
/* Decode-only render (no DSP) of one file to a float WAV, for null tests that do not
   depend on the UI. Paths:
     legacy  the app's current decoder: Chromium decodeAudioData (what LegacyEngine, B02,
             plays), run inside the real app at the file's own sample rate
     ffmpeg  the reference: ffmpeg straight to float32
   B09 adds its FFmpeg-sidecar path here when it lands.
   CLI: node tools/listen/render.mjs <in> <out.wav> [--path legacy|ffmpeg] */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { run, FFPROBE } from '../fixtures/lib/ffmpeg.mjs';
import { decodeWav, encodeWav } from './lib/wav.mjs';
import { b64ToF32, launch } from './app.mjs';

/** @typedef {{sampleRate: number, channels: Float32Array[]}} Audio */

/** @param {string} file @returns {Promise<{sampleRate: number, channels: number, bitDepth: number | null, codec: string}>} */
export async function probe(file) {
  const out = await run(['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate,channels,bits_per_raw_sample,bits_per_sample,codec_name', '-of', 'json', file], { bin: FFPROBE });
  const s = JSON.parse(out.toString()).streams[0];
  const bits = Number(s.bits_per_raw_sample) || Number(s.bits_per_sample) || null;
  return { sampleRate: Number(s.sample_rate), channels: s.channels, bitDepth: bits, codec: s.codec_name };
}

/** @param {string} file @returns {Promise<Audio>} */
export async function renderFfmpeg(file) {
  const wav = await run(['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-c:a', 'pcm_f32le', '-f', 'wav', '-']);
  const { sampleRate, channels } = decodeWav(wav);
  return { sampleRate, channels };
}

/**
 * @param {import('playwright').Page} page  a page of the app in test mode
 * @param {string} file
 * @returns {Promise<Audio | {error: string}>}
 */
export async function renderLegacy(page, file) {
  const { sampleRate } = await probe(file);
  const r = await page.evaluate(
    async ({ b64, sampleRate }) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const ac = new OfflineAudioContext({ numberOfChannels: 2, length: 1, sampleRate });
      let buf;
      try {
        buf = await ac.decodeAudioData(bytes.buffer);
      } catch (e) {
        return { error: String(/** @type {any} */ (e)?.message || e) };
      }
      const enc = (/** @type {Float32Array} */ a) => {
        const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        let s = '';
        for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
        return btoa(s);
      };
      const channels = [];
      for (let c = 0; c < buf.numberOfChannels; c++) channels.push(enc(buf.getChannelData(c)));
      return { sampleRate: buf.sampleRate, channels };
    },
    { b64: readFileSync(file).toString('base64'), sampleRate },
  );
  if ('error' in r) return { error: /** @type {string} */ (r.error) };
  return { sampleRate: r.sampleRate, channels: r.channels.map(b64ToF32) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { path: { type: 'string', default: 'legacy' } } });
  const [input, output] = positionals;
  if (!input || !output) {
    console.error('usage: render.mjs <in> <out.wav> [--path legacy|ffmpeg]');
    process.exit(2);
  }
  /** @type {Audio | {error: string}} */
  let a;
  if (values.path === 'ffmpeg') a = await renderFfmpeg(input);
  else {
    const { app, page } = await launch({ env: { STACK_AUDIO_SINK: 'none' } });
    try {
      a = await renderLegacy(page, input);
    } finally {
      await app.close();
    }
  }
  if ('error' in a) {
    console.error(`render: ${a.error}`);
    process.exit(1);
  }
  writeFileSync(output, encodeWav(a, 'f32'));
  console.log(`${output}: ${a.channels.length} ch, ${a.sampleRate} Hz, ${a.channels[0].length} frames`);
}
