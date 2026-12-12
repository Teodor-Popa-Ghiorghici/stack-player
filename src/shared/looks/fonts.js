/* Fonts per role (B26): the user picks any installed font for the interface, the overlays
   and the lyrics; the theme's own fonts stay behind each as fallbacks. Names follow the
   theme schema's rule (letters, digits, spaces, hyphens, underscores), so a name can never
   carry a stylesheet of its own. */

/** Faces offered in the picker's list (any installed name may be typed). */
export const COMMON_FONTS = ['Arial', 'Calibri', 'Cambria', 'Consolas', 'Courier New', 'DejaVu Sans', 'DejaVu Serif', 'Georgia', 'Inter',
  'Liberation Sans', 'Noto Sans', 'Noto Serif', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Ubuntu', 'Verdana', 'VT323'];

export const ROLES = /** @type {const} */ (['ui', 'overlay', 'lyrics']);
const NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,62}$/;

/** @param {unknown} s */
export const fontName = (s) => {
  const v = String(s ?? '').trim().replace(/^["']|["']$/g, '');
  return NAME.test(v) ? v : '';
};

/**
 * The CSS for the chosen fonts; '' when none. Each role sets a variable the page already reads
 * (--font-ui, --font-overlay) or a lyrics rule, with the theme's value after it.
 * @param {Record<string, string>} fonts role -> family
 */
export function fontCss(fonts) {
  const out = [];
  const f = (/** @type {string} */ r) => fontName(fonts[r]);
  if (f('ui')) out.push(`:root:root { --font-ui: "${f('ui')}", "VT323", monospace; }`);
  if (f('overlay')) out.push(`:root:root { --font-overlay: "${f('overlay')}", system-ui, sans-serif; }`);
  if (f('lyrics')) out.push(`.lyr, .lyr *, .tl-page { font-family: "${f('lyrics')}", var(--font-overlay, system-ui), sans-serif !important; }`);
  return out.join('\n');
}
