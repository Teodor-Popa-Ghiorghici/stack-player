/* Classic skin import (B26): a .wsz is a zip of bitmaps plus two text files. We read the
   colours only: pledit.txt (the playlist's Normal, Current, NormalBG, SelectedBG) and
   viscolor.txt (24 visualiser colours: background, then the spectrum from top to bottom),
   and make a Stack theme from them. The bitmaps are not drawn: our layout is not theirs. */

/** pledit.txt: `Key=#RRGGBB` lines under [Text]. @param {string} text */
export function readPledit(text) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*([A-Za-z]+)\s*=\s*#?([0-9a-f]{6})\b/i.exec(line);
    if (m) out[m[1].toLowerCase()] = `#${m[2].toLowerCase()}`;
  }
  return out;
}

/** viscolor.txt: up to 24 lines `r,g,b, // comment`. @param {string} text @returns {string[]} */
export function readViscolor(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(line);
    if (m) out.push('#' + [m[1], m[2], m[3]].map((v) => Math.min(255, +v).toString(16).padStart(2, '0')).join(''));
  }
  return out.slice(0, 24);
}

/** @param {string} hex @param {number} k -1..1, darker to lighter */
export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k));
  return '#' + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

/** @param {string} hex */
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/**
 * A theme.json object from a skin's colours.
 * @param {{name: string, pledit: Record<string, string>, vis: string[]}} s @param {string} id
 */
export function skinTheme(s, id) {
  const bg = s.pledit.normalbg || s.vis[0] || '#000000';
  const fg = s.pledit.normal || s.vis[2] || '#00ff00';
  const hi = s.pledit.current || s.vis[4] || '#ffffff';
  const sel = s.pledit.selectedbg || shade(bg, 0.25);
  const spec = s.vis.length >= 18 ? s.vis.slice(2, 18) : [hi, fg];
  const dark = lum(bg) < 0.5;
  const raise = (/** @type {number} */ k) => shade(bg, dark ? k : -k);
  return {
    format: 'stacktheme/1',
    id,
    name: s.name.slice(0, 80),
    author: 'Classic skin',
    description: 'Colours read from a classic .wsz skin',
    tokens: {
      'face.black': raise(-0.2), 'face.case': bg, 'face.panel': raise(0.12), 'face.panelHi': raise(0.22),
      'face.brush': shade(fg, -0.35), 'face.brushHi': fg, 'face.lcd': shade(bg, -0.3), 'face.lcdOn': hi,
      'face.lcdDim': shade(hi, -0.55), 'face.lcdOff': shade(hi, -0.75), 'face.amber': spec[0], 'face.amberDim': shade(spec[0], -0.55),
      'face.green': spec[Math.floor(spec.length / 2)], 'face.cyan': spec[spec.length - 1], 'face.white': hi,
      'ui.bg': bg, 'ui.chrome': raise(-0.1), 'ui.surface': raise(0.06), 'ui.surfaceRaised': raise(0.14),
      'ui.text': fg, 'ui.textBright': hi, 'ui.textDim': shade(fg, -0.3), 'ui.accent': spec[0], 'ui.selection': sel,
    },
  };
}
