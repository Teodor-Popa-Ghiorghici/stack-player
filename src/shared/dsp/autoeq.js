/* Equalizer APO config parser for AutoEq's ParametricEQ.txt and hand-written files.
   Tolerant: any case, any spacing, comments (# ; //), unit words optional, "Filter:" or
   "Filter 12:". Lines it cannot use become warnings instead of failing the import. */

/** @typedef {import('./biquad.js').Band} Band */
/** @typedef {import('./biquad.js').BandType} BandType */
/** @typedef {{preamp: number, bands: Band[], warnings: {line: number, msg: string}[]}} EqFile */

/** @type {Record<string, BandType>} */
const TYPES = {
  PK: 'peaking',
  PEQ: 'peaking',
  MODAL: 'peaking',
  LSC: 'lowshelf',
  LS: 'lowshelf',
  LSQ: 'lowshelf',
  HSC: 'highshelf',
  HS: 'highshelf',
  HSQ: 'highshelf',
  LP: 'lowpass',
  LPQ: 'lowpass',
  HP: 'highpass',
  HPQ: 'highpass',
};

/* number with optional sign, decimals, exponent; comma decimals from some locales */
const NUM = '([-+]?(?:\\d+(?:[.,]\\d*)?|[.,]\\d+)(?:e[-+]?\\d+)?)';
const num = (/** @type {string} */ s) => Number(s.replace(',', '.'));

/** @param {string} line */
function stripComment(line) {
  const i = line.search(/#|;|\/\//);
  return (i < 0 ? line : line.slice(0, i)).trim();
}

/**
 * @param {string} text
 * @returns {EqFile}
 */
export function parseEqApo(text) {
  /** @type {EqFile} */
  const out = { preamp: 0, bands: [], warnings: [] };
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = stripComment(raw);
    if (!line) return;
    const warn = (/** @type {string} */ msg) => out.warnings.push({ line: i + 1, msg });
    const pre = line.match(new RegExp(`^preamp\\s*:\\s*${NUM}`, 'i'));
    if (pre) {
      /* APO adds every Preamp line together */
      out.preamp += num(pre[1]);
      return;
    }
    const f = line.match(/^filter\s*\d*\s*:\s*(.*)$/i);
    if (!f) return warn(`ignored: ${line}`);
    const body = f[1];
    const head = body.match(/^(on|off)\s+([a-z]+)\b/i);
    if (!head) return warn(`filter without ON/OFF and type: ${body}`);
    const code = head[2].toUpperCase();
    const type = TYPES[code];
    if (!type) return warn(`unsupported filter type ${head[2]}`);
    /* APO's LS/HS give a centre frequency, LSC/HSC a corner; both are read as RBJ f0 */
    if (code === 'LS' || code === 'HS') warn(`${code} read as ${code}C: check the curve`);
    const fc = body.match(new RegExp(`\\bfc\\s*${NUM}\\s*(k?)`, 'i'));
    if (!fc) return warn('filter without Fc');
    const freq = num(fc[1]) * (fc[2] ? 1000 : 1);
    const gm = body.match(new RegExp(`\\bgain\\s*${NUM}`, 'i'));
    const qm = body.match(new RegExp(`\\bq\\s*${NUM}`, 'i'));
    const bw = body.match(new RegExp(`\\bbw\\s*(?:oct)?\\s*${NUM}`, 'i'));
    const needsGain = type === 'peaking' || type === 'lowshelf' || type === 'highshelf';
    if (needsGain && !gm) return warn('filter without Gain');
    let q = qm ? num(qm[1]) : 0;
    /* bandwidth in octaves -> Q (RBJ relation for the analogue prototype) */
    if (!qm && bw) q = 1 / (2 * Math.sinh((Math.LN2 / 2) * num(bw[1])));
    if (!(freq > 0) || !(q >= 0)) return warn('filter with an invalid number');
    /* "Fc 1,000 Hz" reads as 1 Hz: no real EQ band sits that low */
    if (freq < 10) warn(`Fc ${freq} Hz is below 10 Hz: check the number`);
    /** @type {Band} */
    const band = { type, freq, gain: gm ? num(gm[1]) : 0, q: q || Math.SQRT1_2 };
    if (head[1].toLowerCase() === 'off') band.on = false;
    out.bands.push(band);
  });
  return out;
}

/**
 * Writes bands back in the AutoEq / APO format (for export and round trips).
 * @param {{preamp: number, bands: Band[]}} eq
 */
export function formatEqApo(eq) {
  /** @type {Record<string, string>} */
  const code = {
    peaking: 'PK',
    lowshelf: 'LSC',
    highshelf: 'HSC',
    lowpass: 'LPQ',
    highpass: 'HPQ',
  };
  const r = (/** @type {number} */ v, /** @type {number} */ d) => Number(v.toFixed(d));
  const out = [`Preamp: ${r(eq.preamp, 2)} dB`];
  eq.bands.forEach((b, i) => {
    const onOff = b.on === false ? 'OFF' : 'ON';
    const gain = b.type.endsWith('pass') ? '' : ` Gain ${r(b.gain, 2)} dB`;
    out.push(
      `Filter ${i + 1}: ${onOff} ${code[b.type]} Fc ${r(b.freq, 2)} Hz${gain} Q ${r(b.q, 3)}`,
    );
  });
  return out.join('\n') + '\n';
}
