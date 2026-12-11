/* First run (B10): "Where is your music?" with a folder picker, or start empty. Nothing
   else. Shown once, while library.firstRun is 'pending' and the library has no folders. */

/**
 * @param {{host: HTMLElement, commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings, t: (k: string, p?: any) => string,
 *   library: () => import('../../contracts/library.js').Library}} o
 */
export async function mountFirstRun(o) {
  const { commands, t } = o;
  /** @type {HTMLElement | null} */
  let box = null;
  const close = () => {
    box?.remove();
    box = null;
  };
  commands.register({
    id: 'firstrun.pick-folder',
    labelKey: 'library:cmd.firstrun-pick',
    hidden: true,
    run: async (path) => {
      if (await commands.run('library.add-folder', path)) close();
    },
  });
  commands.register({
    id: 'firstrun.start-empty',
    labelKey: 'library:cmd.firstrun-empty',
    hidden: true,
    run: () => (o.settings.set('library.firstRun', 'done'), close()),
  });
  const lib = /** @type {any} */ (o.library());
  if (o.settings.get('library.firstRun') !== 'pending' || typeof lib.roots !== 'function') return;
  if ((await lib.roots()).length) return o.settings.set('library.firstRun', 'done');

  const el = (/** @type {string} */ tag, /** @type {string} */ text) => {
    const e = document.createElement(tag);
    e.textContent = text;
    return e;
  };
  box = document.createElement('div');
  box.className = 'firstrun';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', t('library:firstrun.title'));
  const card = document.createElement('div');
  const pick = el('button', t('library:firstrun.pick'));
  pick.className = 'on';
  const empty = el('button', t('library:firstrun.empty'));
  pick.addEventListener('click', () => commands.run('firstrun.pick-folder').catch(console.error));
  empty.addEventListener('click', () => commands.run('firstrun.start-empty').catch(console.error));
  card.append(el('h2', t('library:firstrun.title')), el('p', t('library:firstrun.body')), pick, empty);
  box.appendChild(card);
  o.host.appendChild(box);
  setTimeout(() => pick.focus(), 0);
}
