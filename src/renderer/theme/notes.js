/* A short note at the foot of the window: "Theme imported", or why a file was refused. */

/** @typedef {import('../../shared/theme/schema.js').ThemeError} ThemeError */

export function createNotes() {
  const box = document.createElement('div');
  box.className = 'th-note';
  box.setAttribute('role', 'status');
  box.setAttribute('aria-live', 'polite');
  box.hidden = true;
  document.body.appendChild(box);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  return {
    box,
    /** @param {string} text @param {'ok' | 'error'} kind */
    show(text, kind) {
      box.textContent = text;
      box.dataset.kind = kind;
      box.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => (box.hidden = true), kind === 'error' ? 9000 : 3500);
    },
  };
}

/**
 * The first few reasons, in words: theme:error.<code> with the path and the limits.
 * @param {(k: string, p?: any) => string} t @param {(k: string) => boolean} has @param {ThemeError[]} errors
 */
export function errorText(t, has, errors) {
  const words = errors.slice(0, 3).map((e) => {
    const k = `theme:error.${e.code}`;
    return has(k) ? t(k, { path: e.path, ...(e.params || {}) }) : t('theme:error.other', { code: e.code, path: e.path });
  });
  if (errors.length > 3) words.push(t('theme:error.more', { n: errors.length - 3 }));
  return words.join(' ');
}
