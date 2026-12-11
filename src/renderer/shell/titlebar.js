/* A minimal title bar for the frameless window: a drag strip and the three window
   buttons. The face (B02) and layouts (B19) may restyle or replace it. */

/** @param {any} ctx */
export function mountTitlebar(ctx) {
  const { i18n, commands } = ctx;
  const bar = document.createElement('div');
  bar.className = 'shell-titlebar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', i18n.t('shell:titlebar.label'));
  /** @type {[string, string, string][]} */
  const buttons = [
    ['shell.minimize', 'shell:cmd.minimize', '–'],
    ['shell.maximize', 'shell:cmd.maximize', '□'],
    ['shell.close', 'shell:cmd.close', '✕'],
  ];
  for (const [id, key, glyph] of buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.command = id;
    b.setAttribute('aria-label', i18n.t(key));
    b.title = i18n.t(key);
    b.textContent = glyph;
    bar.append(b);
  }
  bar.addEventListener('click', (e) => {
    const id = /** @type {HTMLElement} */ (e.target).closest('button')?.dataset.command;
    if (id) void commands.run(id);
  });
  bar.addEventListener('dblclick', (e) => {
    if (e.target === bar) void commands.run('shell.maximize');
  });
  document.body.prepend(bar);
  document.documentElement.classList.add('shell-frameless');
}
