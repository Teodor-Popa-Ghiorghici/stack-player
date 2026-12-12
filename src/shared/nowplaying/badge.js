/* The format badge: what the file is, in the few characters a listener checks
   ("FLAC 24/96", "MP3"). Codec names are names, not words, so they are not translated;
   the renderer joins the parts with t('nowplaying:badge.*'). */

const LOSSLESS = new Set(['flac', 'alac', 'wav', 'aiff', 'aif', 'ape', 'wv', 'wavpack', 'tta', 'pcm', 'dsd', 'dsf', 'dff']);

/**
 * @param {{codec?: string, sampleRate?: number, bitDepth?: number, channels?: number, path?: string} | null | undefined} t
 * @returns {{codec: string, bits: number, khz: string, lossless: boolean, hires: boolean} | null}
 */
export function badge(t) {
  if (!t) return null;
  const ext = (String(t.path || '').match(/\.([a-z0-9]{2,5})$/i)?.[1] || '').toLowerCase();
  const raw = String(t.codec || ext || '').toLowerCase();
  if (!raw) return null;
  const codec = raw === 'aif' ? 'AIFF' : raw === 'wv' ? 'WAVPACK' : raw.toUpperCase();
  const bits = Number(t.bitDepth) > 0 ? Math.round(Number(t.bitDepth)) : 0;
  const rate = Number(t.sampleRate) > 0 ? Number(t.sampleRate) : 0;
  /* 44100 -> "44.1", 96000 -> "96" */
  const khz = rate ? String(Math.round(rate / 100) / 10) : '';
  const lossless = LOSSLESS.has(raw);
  return { codec, bits, khz, lossless, hires: lossless && (bits > 16 || rate > 48000) };
}
