/* The renderer's side of the decode service: open() asks main for a decode and resolves
   with its MessagePort and the stream's format once FFmpeg has started. */

/** @typedef {import('../../main/decode/info.js').SourceInfo} SourceInfo */
/**
 * @typedef {{port: MessagePort | null, rate: number, channels: number, info: SourceInfo | null,
 *   absent: boolean, spawnMs: number, error?: string}} Opened
 * @typedef {{open: (id: string, req: object) => void, peaks: (req: object, buckets: number) => Promise<number[] | null>,
 *   config: () => {sink: string, decoder: string}}} DecodeBridge
 */

/** @param {DecodeBridge | undefined} bridge */
export function createDecodeClient(bridge) {
  /** @type {Map<string, (p: MessagePort) => void>} */
  const waiting = new Map();
  let seq = 0;
  addEventListener('message', (e) => {
    const id = e.data && e.data.stackDecodePort;
    if (e.source !== window || typeof id !== 'string' || !e.ports[0]) return;
    const w = waiting.get(id);
    /* not ours (a listen suite opens its own decodes): leave it to its owner */
    if (!w) return;
    waiting.delete(id);
    w(e.ports[0]);
  });

  /**
   * @param {{path?: string, bytes?: ArrayBuffer, key?: string, name?: string, start?: number, rate?: number}} req
   * @returns {Promise<Opened>}
   */
  async function open(req) {
    if (!bridge) return { port: null, rate: 0, channels: 0, info: null, absent: true, spawnMs: 0 };
    const id = `d${++seq}`;
    const port = await new Promise((/** @type {(p: MessagePort) => void} */ res) => {
      waiting.set(id, res);
      bridge.open(id, req);
    });
    return new Promise((resolve) => {
      port.onmessage = (e) => {
        const m = e.data;
        /* only the first message is read here; the worklet takes the port from then on */
        port.onmessage = null;
        if (m.type === 'format' && !m.absent)
          resolve({ port, rate: m.rate, channels: m.channels, info: m.info, absent: false, spawnMs: m.spawnMs });
        else if (m.type === 'format') resolve({ port: null, rate: 0, channels: 0, info: null, absent: true, spawnMs: 0 });
        else {
          port.close();
          resolve({ port: null, rate: 0, channels: 0, info: null, absent: false, spawnMs: 0, error: m.message || 'decode failed' });
        }
      };
    });
  }

  return {
    open,
    /** @param {object} req @param {number} buckets */
    peaks: (req, buckets) => (bridge ? bridge.peaks(req, buckets).catch(() => null) : Promise.resolve(null)),
    config: () => (bridge ? bridge.config() : { sink: '', decoder: 'none' }),
  };
}
