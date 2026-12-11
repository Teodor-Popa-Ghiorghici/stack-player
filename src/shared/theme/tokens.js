/* The design tokens: every colour, font and size the app paints with has a name here.
   A theme sets some of them; the rest fall back to these defaults, which are the
   Holytron Rack (the look B02 ported), so an empty theme looks exactly like today.

   kind 'ink'   a canvas colour of the rack face, #rrggbb (the face mixes them, so no alpha)
   kind 'color' a DOM colour, #rgb, #rrggbb or #rrggbbaa
   kind 'font'  a font-family list of installed or bundled faces (never a file or URL)
   kind 'px'    a length in CSS pixels, within [min, max]
   kind 'num'   a plain number, within [min, max]
   `ink` is the key of the face's ink object (F.P) a face token writes. */

/** @typedef {'ink' | 'color' | 'font' | 'px' | 'num'} TokenKind */
/** @typedef {{name: string, kind: TokenKind, def: string | number, ink?: string, min?: number, max?: number, group: string}} Token */

const FACE_FONT = '"VT323", "Galmuri11", "Courier New", "Noto Sans Mono", "DejaVu Sans Mono", "Segoe UI", "Noto Sans", "Noto Sans CJK JP", "Yu Gothic", "Malgun Gothic", "Microsoft YaHei", monospace';

/** @type {Array<[string, string, string]>} name, face ink key, default */
const INKS = [
  ['face.black', 'black', '#0a0a0c'], ['face.case', 'case_', '#1c1d21'], ['face.panel', 'panel', '#33353c'],
  ['face.panelHi', 'panelHi', '#4a4d56'], ['face.brush', 'brush', '#6e727d'], ['face.brushHi', 'brushHi', '#9aa0ad'],
  ['face.screw', 'screw', '#25262b'], ['face.screwText', 'screwText', '#7d8494'], ['face.wood', 'wood', '#4a3220'],
  ['face.woodHi', 'woodHi', '#63432b'], ['face.lcd', 'lcd', '#0d2018'], ['face.lcdOn', 'lcdOn', '#5bff9e'],
  ['face.lcdDim', 'lcdDim', '#1d5c3a'], ['face.lcdOff', 'lcdOff', '#153f2a'], ['face.digOff', 'digOff', '#12301f'],
  ['face.amber', 'amber', '#ffb43c'], ['face.amberDim', 'amberDim', '#6b4a18'], ['face.red', 'red', '#ff4a3c'],
  ['face.green', 'green', '#5bff6e'], ['face.cyan', 'cyan', '#4fe3ff'], ['face.white', 'white', '#e8ecf2'],
  ['face.platter', 'platter', '#c8ccd4'], ['face.groove', 'groove', '#9aa0ad'], ['face.grooveDark', 'grooveDark', '#7b808c'],
  ['face.hub', 'hub', '#d7dbe2'], ['face.hubRing', 'hubRing', '#8b909b'], ['face.vuFace', 'vuFace', '#e8e2c8'],
  ['face.vuInk', 'vuInk', '#3a3630'], ['face.vuHot', 'vuHot', '#c03020'], ['face.vuNeedle', 'vuNeedle', '#201c18'],
  ['face.grid', 'grid', '#0f1418'], ['face.scopeAxis', 'scopeAxis', '#16303f'],
];

/** @type {Array<[string, string]>} */
const COLORS = [
  ['ui.bg', '#000000'], ['ui.fg', '#ffffff'], ['ui.chrome', '#0a0a0c'], ['ui.surface', '#1c1d21'],
  ['ui.surfaceRaised', '#2a2c33'], ['ui.border', '#4a4d56'], ['ui.barBorder', '#555555'], ['ui.button', '#aaaaaa'],
  ['ui.text', '#b4b9c4'], ['ui.textDim', '#8d929d'], ['ui.textBright', '#e8ecf2'], ['ui.accent', '#ffb43c'],
  ['ui.onAccent', '#000000'], ['ui.selection', '#3a3220'], ['ui.scrim', '#00000099'], ['ui.ok', '#55ff55'],
  ['ui.warn', '#f0b040'], ['ui.danger', '#c42b1c'], ['ui.overlayBg', '#14170f'], ['ui.overlayFg', '#d8f0c8'],
  ['ui.overlayDim', '#7f9a72'], ['ui.overlayHi', '#2c4a22'], ['ui.menuBg', '#101114'], ['ui.menuFg', '#e6e8ee'],
  ['ui.menuBorder', '#6b7180'], ['ui.menuHead', '#ffb000'], ['ui.menuHover', '#2a2d35'],
];

/** @type {Token[]} */
export const TOKENS = [
  ...INKS.map(([name, ink, def]) => ({ name, kind: /** @type {TokenKind} */ ('ink'), def, ink, group: 'face' })),
  ...COLORS.map(([name, def]) => ({ name, kind: /** @type {TokenKind} */ ('color'), def, group: 'ui' })),
  { name: 'font.ui', kind: 'font', def: '"VT323", "Galmuri11", "Courier New", monospace', group: 'type' },
  { name: 'font.face', kind: 'font', def: FACE_FONT, group: 'type' },
  { name: 'font.overlay', kind: 'font', def: 'system-ui, sans-serif', group: 'type' },
  { name: 'size.text', kind: 'px', def: 17, min: 10, max: 32, group: 'type' },
  { name: 'size.small', kind: 'px', def: 14, min: 9, max: 28, group: 'type' },
  { name: 'size.heading', kind: 'px', def: 24, min: 12, max: 48, group: 'type' },
  { name: 'size.radius', kind: 'px', def: 0, min: 0, max: 16, group: 'type' },
  { name: 'face.textScale', kind: 'num', def: 1.7, min: 1.2, max: 2.2, group: 'type' },
];

export const BY_NAME = new Map(TOKENS.map((t) => [t.name, t]));
export const GROUPS = ['face', 'ui', 'type'];

/** Album colour on the face: none, the lights only, lights + LCD + a tint in the metal, or all that plus the picture blurred behind the rack. */
export const ALBUM_MODES = ['off', 'accents', 'full', 'blurred'];
/* the inks palette.js themeFrom() writes, and the part of them that is "accents" */
export const ACCENT_INKS = ['amber', 'amberDim', 'cyan', 'green'];

/** The surfaces a texture can be laid on. metal and glass are drawn on the face's canvas. */
export const SURFACES = ['window', 'chrome', 'panel', 'metal', 'glass'];
export const PATTERNS = ['brushed', 'wood', 'paper', 'felt', 'carbon', 'grain', 'crt'];
export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'darken', 'lighten', 'color-dodge', 'color-burn'];

/** Every token at its default: the Holytron Rack. @returns {Record<string, string | number>} */
export function defaults() {
  /** @type {Record<string, string | number>} */
  const o = {};
  for (const t of TOKENS) o[t.name] = t.def;
  return o;
}

/** A CSS custom property name for a token: ui.textDim -> --ui-text-dim. @param {string} name */
export const cssVar = (name) => '--' + name.replace(/\./g, '-').replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
