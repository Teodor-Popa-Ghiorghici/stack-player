/* Small DOM helpers for the library screen. */

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag @param {string | null} [cls] @param {string | null} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** A command run from the UI: failures are logged, never thrown at an event handler.
 * @param {import('../../contracts/commands.js').Commands} commands */
export const runner = (commands) => ({
  /** @param {string} id @param {unknown} [args] */
  run: (id, args) => commands.run(id, args).catch((e) => console.error(`command ${id} failed: ${e?.message || e}`)),
});

/** A button whose click runs a command. @param {{run: (id: string, args?: unknown) => unknown}} commands
 * @param {string} label @param {string} id @param {unknown} [args] @param {string} [cls] */
export function cmdButton(commands, label, id, args, cls) {
  const b = el('button', cls || null, label);
  b.type = 'button';
  b.dataset.cmd = id;
  b.addEventListener('click', () => commands.run(id, args));
  return b;
}
