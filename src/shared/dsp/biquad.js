/* Biquad designs from the RBJ Audio EQ Cookbook, the same maths Equalizer APO and Web
   Audio's BiquadFilterNode use, so a curve drawn here is the curve the engine plays.
   Shelves take Q directly (Web Audio fixes shelf slope at S = 1, i.e. Q = 1/sqrt 2;
   other Q values need IIRFilterNode or a worklet fed by coefficients()). */

/** @typedef {'peaking' | 'lowshelf' | 'highshelf' | 'lowpass' | 'highpass'} BandType */
/**
 * One parametric band. gain is ignored by the pass filters.
 * @typedef {{type: BandType, freq: number, gain: number, q: number, on?: boolean}} Band
 */
/** Normalised so a0 = 1. @typedef {{b0: number, b1: number, b2: number, a1: number, a2: number}} Coefs */

export const BAND_TYPES = /** @type {const} */ ([
  'peaking',
  'lowshelf',
  'highshelf',
  'lowpass',
  'highpass',
]);

export const Q_BUTTERWORTH = Math.SQRT1_2;

/**
 * @param {Band} band
 * @param {number} sampleRate
 * @returns {Coefs}
 */
export function coefficients(band, sampleRate) {
  /* clamp below Nyquist: a band set for 48 kHz must not blow up at 44.1 kHz */
  const f = Math.min(Math.max(band.freq, 1), sampleRate * 0.4999);
  const q = band.q > 0 ? band.q : Q_BUTTERWORTH;
  const w0 = (2 * Math.PI * f) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const A = Math.pow(10, (band.gain || 0) / 40);
  let b0, b1, b2, a0, a1, a2;
  switch (band.type) {
    case 'peaking':
      b0 = 1 + alpha * A;
      b1 = -2 * cos;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos;
      a2 = 1 - alpha / A;
      break;
    case 'lowshelf': {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cos + s);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - s);
      a0 = A + 1 + (A - 1) * cos + s;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - s;
      break;
    }
    case 'highshelf': {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cos + s);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - s);
      a0 = A + 1 - (A - 1) * cos + s;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - s;
      break;
    }
    case 'lowpass':
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = b0;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case 'highpass':
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = b0;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    default:
      throw new Error(`unknown band type ${band.type}`);
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/**
 * Magnitude of one biquad in dB at frequency f.
 * @param {Coefs} c
 * @param {number} f
 * @param {number} sampleRate
 */
export function coefsDb(c, f, sampleRate) {
  const w = (2 * Math.PI * f) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  const nr = c.b0 + c.b1 * c1 + c.b2 * c2;
  const ni = -(c.b1 * s1 + c.b2 * s2);
  const dr = 1 + c.a1 * c1 + c.a2 * c2;
  const di = -(c.a1 * s1 + c.a2 * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}

/** @param {Band} b */
const active = (b) => b.on !== false;

/**
 * Summed magnitude of a chain of bands in dB at f (bands that are off are skipped).
 * @param {Band[]} bands
 * @param {number} f
 * @param {number} sampleRate
 */
export function chainDb(bands, f, sampleRate) {
  let db = 0;
  for (const b of bands) if (active(b)) db += coefsDb(coefficients(b, sampleRate), f, sampleRate);
  return db;
}

/**
 * Log-spaced frequencies, for drawing and for searching a curve.
 * @param {number} points
 * @param {number} [fmin]
 * @param {number} [fmax]
 */
export function logFreqs(points, fmin = 20, fmax = 20000) {
  const out = new Float64Array(points);
  const r = Math.log(fmax / fmin);
  for (let i = 0; i < points; i++) out[i] = fmin * Math.exp((r * i) / Math.max(1, points - 1));
  return out;
}

/**
 * The summed curve for drawing: dB at log-spaced frequencies. Coefficients are designed
 * once per band, not once per point, so a 20-band curve redraws within a frame.
 * @param {Band[]} bands
 * @param {number} sampleRate
 * @param {{points?: number, fmin?: number, fmax?: number}} [opts]
 * @returns {{freqs: Float64Array, db: Float64Array}}
 */
export function curve(bands, sampleRate, opts = {}) {
  const fmax = Math.min(opts.fmax ?? 20000, sampleRate * 0.4999);
  const freqs = logFreqs(opts.points ?? 256, opts.fmin ?? 20, fmax);
  const db = new Float64Array(freqs.length);
  const cs = bands.filter(active).map((b) => coefficients(b, sampleRate));
  for (let i = 0; i < freqs.length; i++) {
    let s = 0;
    for (const c of cs) s += coefsDb(c, freqs[i], sampleRate);
    db[i] = s;
  }
  return { freqs, db };
}

/**
 * Stateful chain for blocks of samples, one channel. Transposed direct form II in
 * float64: low noise, no allocation per block, safe inside an AudioWorklet.
 * @param {Band[]} bands
 * @param {number} sampleRate
 */
export function createChain(bands, sampleRate) {
  const cs = bands.filter(active).map((b) => coefficients(b, sampleRate));
  const z1 = new Float64Array(cs.length);
  const z2 = new Float64Array(cs.length);
  return {
    /**
     * Filters in place. Input and output may be the same array.
     * @param {Float32Array | Float64Array} input
     * @param {Float32Array | Float64Array} [output]
     */
    process(input, output = input) {
      for (let n = 0; n < input.length; n++) {
        let x = input[n];
        for (let k = 0; k < cs.length; k++) {
          const c = cs[k];
          const y = c.b0 * x + z1[k];
          z1[k] = c.b1 * x - c.a1 * y + z2[k];
          z2[k] = c.b2 * x - c.a2 * y;
          x = y;
        }
        output[n] = x;
      }
    },
    reset() {
      z1.fill(0);
      z2.fill(0);
    },
  };
}
