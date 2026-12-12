/* About and Help commands (B24). Words: locales/<lang>/about.json and help.json. */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, about: {open: () => unknown, close: () => unknown, toggle: (id: string) => unknown},
 *   help: {open: () => unknown, close: () => unknown, scrollTo: (id: string) => unknown}}} o
 */
export function registerPageCommands(o) {
  const { commands, about, help } = o;
  commands.register({ id: 'about.open', labelKey: 'about:cmd.open', icon: 'info', run: () => (help.close(), about.open()) });
  commands.register({ id: 'about.close', labelKey: 'about:cmd.close', hidden: true, run: () => about.close() });
  commands.register({ id: 'about.licence', labelKey: 'about:cmd.open', hidden: true, run: (id) => about.toggle(String(id)) });
  commands.register({ id: 'help.topic', labelKey: 'help:cmd.open', hidden: true, run: (id) => help.scrollTo(String(id)) });
  commands.register({ id: 'help.open', labelKey: 'help:cmd.open', icon: 'info', keys: ['F1'], run: () => (about.close(), help.open()) });
  commands.register({ id: 'help.close', labelKey: 'help:cmd.close', hidden: true, run: () => help.close() });
}
