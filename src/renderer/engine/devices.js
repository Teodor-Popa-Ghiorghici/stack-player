/* Output devices: the list for a picker (enumerateDevices) and switching an open context
   (setSinkId). With STACK_AUDIO_SINK=none (tests, CI) there is only the null sink. */

/** @typedef {import('../../contracts/engine.js').Device} Device */

/** @param {string} sink  the env's sink ('none' or '') @returns {Promise<Device[]>} */
export async function listDevices(sink) {
  if (sink === 'none') return [{ id: 'none', label: 'No output (test sink)', kind: 'none' }];
  const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
  const outs = (all || []).filter((d) => d.kind === 'audiooutput');
  return outs.length
    ? outs.map((d) => ({ id: d.deviceId, label: d.label || d.deviceId, kind: /** @type {const} */ ('shared') }))
    : [{ id: 'default', label: 'System output', kind: 'shared' }];
}

/**
 * @param {AudioContext | undefined} ctx @param {string} id  '' for the system default
 * @param {(lvl: 'warn', msg: string) => void} log
 */
export async function useDevice(ctx, id, log) {
  if (!ctx) return;
  /* a device that has gone away keeps the current one rather than going silent */
  await /** @type {any} */ (ctx).setSinkId(id).catch((/** @type {any} */ e) => log('warn', `setSinkId: ${e?.message || e}`));
}
