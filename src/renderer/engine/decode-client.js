/* The renderer's side of the decode service: open() asks main for a decode and resolves
   with its MessagePort and the stream's format once FFmpeg has started. */

/** @typedef {import('../../main/decode/info.js').SourceInfo} SourceInfo */
/**
 * @typedef {{port: MessagePort | null, rate: number, channels: number, info: SourceInfo | null,
 *   absent: boolean, spawnMs: number, error?: string, early: any[]}} Opened
 *   early: messages that arrived after the format (with a first credit); the worklet takes them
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
   * @param {{path?: string, bytes?: ArrayBuffer, key?: string, name?: string, start?: number, rate?: number, credit?: number}} req
   * @returns {Promise<Opened>}
   */
  async function open(req) {
    const none = { port: null, rate: 0, channels: 0, info: null, spawnMs: 0, early: [] };
    if (!bridge) return { ...none, absent: true };
    const id = `d${++seq}`;
    const port = await new Promise((/** @type {(p: MessagePort) => void} */ res) => {
      waiting.set(id, res);
      bridge.open(id, req);
    });
    return new Promise((resolve) => {
      /** @type {any[]} */
      const early = [];
      let formatted = false;
      port.onmessage = (e) => {
        const m = e.data;
        /* after the format, collect until the port moves to the worklet with them */
        if (formatted) return void early.push(m);
        if (m.type === 'format' && !m.absent) {
          formatted = true;
          resolve({ port, rate: m.rate, channels: m.channels, info: m.info, absent: false, spawnMs: m.spawnMs, early });
        } else if (m.type === 'format') {
          port.close();
          resolve({ ...none, absent: true });
        } else {
          port.close();
          resolve({ ...none, absent: false, error: m.message || 'decode failed' });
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
