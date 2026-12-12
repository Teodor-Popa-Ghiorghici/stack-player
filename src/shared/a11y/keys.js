/* Which plain keys belong to the focused element rather than to the keymap (B22). The
   keymap gives Space, Tab, the arrows and Enter to the player (as the gift did); a person
   on a button or a slider needs those keys to press it, turn it and move on. Chords with
   Ctrl, Alt or Meta are never taken: they stay shortcuts everywhere. */

const PRESS_TAGS = new Set(['BUTTON', 'A', 'SUMMARY']);
const PRESS_ROLES = new Set(['button', 'checkbox', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'link', 'radio']);
const MOVE_ROLES = new Set(['slider', 'spinbutton', 'tab', 'radio', 'menuitem', 'menuitemcheckbox']);
const MOVE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

/** @typedef {{tag: string, role: string | null}} Focused */

/**
 * Does the focused element (or focus navigation) own this chord?
 * @param {string} chord  "Tab", "Shift+Tab", "Space" ... (src/shared/commands/chord.js)
 * @param {Focused | null} el  what has focus; null for the page itself
 * @param {'focus' | 'screens'} tabKey  the a11y.tabKey setting
 */
export function ownsKey(chord, el, tabKey) {
  if (chord === 'Tab' || chord === 'Shift+Tab') return tabKey === 'focus';
  if (!el || el.tag === 'CANVAS' || el.tag === 'BODY') return false;
  if (chord === 'Space' || chord === 'Enter')
    return PRESS_TAGS.has(el.tag) || (!!el.role && PRESS_ROLES.has(el.role));
  if (MOVE_KEYS.has(chord)) return !!el.role && MOVE_ROLES.has(el.role);
  return false;
}
