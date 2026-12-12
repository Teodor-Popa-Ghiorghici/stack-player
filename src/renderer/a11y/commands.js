/* The a11y area's commands (B22): the UI scale on Ctrl+= / Ctrl+- / Ctrl+0 (the keys every
   browser and editor uses), and three switches for the palette. */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands,
 *   settings: import('../../contracts/settings.js').Settings,
 *   scale: {up: () => void, down: () => void, reset: () => void}, motion: () => void}} o
 */
export function registerA11yCommands(o) {
  const { commands, settings } = o;
  /** @param {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} s */
  const reg = (s) => commands.register({ labelKey: `a11y:cmd.${s.id.slice(5)}`, icon: 'a11y', ...s });
  reg({ id: 'a11y.scale-up', keys: ['Ctrl+='], run: o.scale.up });
  reg({ id: 'a11y.scale-down', keys: ['Ctrl+-'], run: o.scale.down });
  reg({ id: 'a11y.scale-reset', keys: ['Ctrl+0'], run: o.scale.reset });
  reg({
    id: 'a11y.tab-key',
    toggled: () => settings.get('a11y.tabKey') === 'focus',
    run: () => settings.set('a11y.tabKey', settings.get('a11y.tabKey') === 'focus' ? 'screens' : 'focus'),
  });
  reg({
    id: 'a11y.motion',
    toggled: () => document.documentElement.classList.contains('a11y-reduce'),
    run: () => {
      settings.set('a11y.motion', document.documentElement.classList.contains('a11y-reduce') ? 'full' : 'reduce');
      o.motion();
    },
  });
  reg({
    id: 'a11y.announce',
    toggled: () => !!settings.get('a11y.announce'),
    run: () => settings.set('a11y.announce', !settings.get('a11y.announce')),
  });
}
