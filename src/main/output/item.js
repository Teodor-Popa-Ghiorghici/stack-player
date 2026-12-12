/* A voice as the native player keeps it, and how it is described to the renderer. */
import { ownFormat } from './pcm.js';

/** @typedef {import('./frames.js').PcmFormat} PcmFormat */
/** @typedef {import('./pcm.js').Attempt} Attempt */
/** @typedef {import('./pcm.js').NativeMode} NativeMode */
/** @typedef {import('../decode/info.js').SourceInfo} SourceInfo */
/**
 * @typedef {{id: string, path: string, start: number, info: SourceInfo, own: PcmFormat,
 *   attempt: Attempt | null, mode: NativeMode, skip: number, limit?: number}} Item
 *   skip/limit: MP4 priming (seconds) and frames in the track (end padding), as B09 trims them
 */

/**
 * @param {{probe: (path: string) => Promise<SourceInfo | null>,
 *   trim: (path: string) => Promise<{skip: number, frames: number, timescale: number} | null>}} o
 * @param {{id: string, path: string, start?: number, mode: NativeMode}} r
 * @returns {Promise<Item | null>}
 */
export async function makeItem(o, r) {
  const info = await o.probe(r.path);
  if (!info) return null;
  const t = await o.trim(r.path).catch(() => null);
  const skip = t?.skip ? t.skip / t.timescale : 0;
  const limit = t ? Math.round((t.frames * info.rate) / t.timescale) : undefined;
  return { id: r.id, path: r.path, start: Math.max(0, r.start || 0), info, own: ownFormat(info), attempt: null, mode: r.mode, skip, limit };
}

/** @param {Item} item @param {Record<string, any> | null} ev  the sidecar's open event */
export function describe(item, ev) {
  const a = item.attempt;
  return {
    id: item.id,
    fmt: a?.fmt || item.own,
    own: item.own,
    pad: !!a?.pad,
    convert: a?.convert || [],
    devContainer: ev?.devContainer ?? null,
  };
}
