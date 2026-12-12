/* The stack-out wire format (docs/decisions/008, native/stack-out/src/main.rs): frames in
   on stdin, JSON lines out on stdout. Pure, so both directions are unit tested. */

/** @typedef {{rate: number, channels: number, bits: number, container: number, float: boolean}} PcmFormat
 *   container: bytes per sample on the wire (2, 3 or 4); bits: the valid bits in it */

/** @param {'F' | 'D' | 'E' | 'X' | 'Q'} kind @param {Uint8Array} [payload] */
export function frame(kind, payload = new Uint8Array(0)) {
  const b = Buffer.alloc(5 + payload.length);
  b.write(kind, 0, 'ascii');
  b.writeUInt32LE(payload.length, 1);
  b.set(payload, 5);
  return b;
}

/** @param {PcmFormat} f */
export function formatFrame(f) {
  const p = Buffer.alloc(11);
  p.writeUInt32LE(f.rate, 0);
  p.writeUInt16LE(f.channels, 4);
  p.writeUInt16LE(f.bits, 6);
  p.writeUInt16LE(f.container, 8);
  p[10] = f.float ? 1 : 0;
  return frame('F', p);
}

/** @param {PcmFormat} a @param {PcmFormat | null | undefined} b */
export const sameFormat = (a, b) =>
  !!b && a.rate === b.rate && a.channels === b.channels && a.bits === b.bits && a.container === b.container && a.float === b.float;

/**
 * Splits a byte stream into JSON events; a line cut by a chunk boundary waits for the rest.
 * A line that is not JSON (a driver printing to stdout) is passed on as {ev: 'noise'}.
 * @param {(e: Record<string, any>) => void} on
 */
export function lineReader(on) {
  let buf = '';
  return (/** @type {Buffer | string} */ chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        on(JSON.parse(line));
      } catch {
        on({ ev: 'noise', text: line.slice(0, 200) });
      }
    }
  };
}
