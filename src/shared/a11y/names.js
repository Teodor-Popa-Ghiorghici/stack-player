/* The name a screen reader says for a button whose face shows symbols or a short engraved
   word (B22): the command's own words, with the button's visible words first when they are
   words the command's name does not already hold (WCAG 2.5.3, label in name). */

/** @param {string} s */
const fold = (s) => s.toLocaleLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');

/**
 * @param {string} visible  what the button shows ("|<<", "GO", "LOAD")
 * @param {string} command  the command's label ("Previous disc", "Load files into the tray")
 */
export function buttonName(visible, command) {
  const v = visible.trim();
  if (!command) return v;
  if (!/\p{L}{2}/u.test(v)) return command;
  /* whole words, as speech control and axe compare: "FLAT" is not in "Flatten the EQ" */
  const words = new Set(fold(command).split(/[^\p{L}\p{N}]+/u));
  return fold(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean).every((w) => words.has(w)) ? command : `${v}, ${command}`;
}
