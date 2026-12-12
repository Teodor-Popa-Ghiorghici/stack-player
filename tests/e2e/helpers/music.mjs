/* A made-up piece of "music" for visual checks (B21): a chord that changes every two
   seconds, a kick on every beat and a hi-hat of noise, 16-bit mono WAV. Generated, never
   real music; deterministic, so screenshots repeat. */

/** @param {number} seconds @param {number} [rate] @returns {Buffer} */
export function musicWav(seconds, rate = 44100) {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  const chords = [[110, 220, 277.2, 329.6, 440], [98, 196, 246.9, 293.7, 392], [87.3, 174.6, 220, 261.6, 349.2], [130.8, 261.6, 329.6, 392, 523.3]];
  let seed = 12345;
  const noise = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const t = i / rate, beat = t % 0.5, chord = chords[Math.floor(t / 2) % chords.length];
    let v = 0;
    for (let k = 0; k < chord.length; k++) v += Math.sin(2 * Math.PI * chord[k] * t * (1 + k * 0.001)) * (0.12 / (k + 1));
    v += Math.sin(2 * Math.PI * (60 - beat * 40) * beat) * Math.exp(-beat * 18) * 0.5;
    const off = (t + 0.25) % 0.5;
    v += noise() * Math.exp(-off * 60) * 0.12;
    v += Math.sin(2 * Math.PI * 3520 * t) * 0.02 * (0.5 + 0.5 * Math.sin(t * 3));
    b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 20000))), 44 + i * 2);
  }
  return b;
}
