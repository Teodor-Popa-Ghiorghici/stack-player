/* The output commands (B20). The mode lives in settings (output.mode), so the panel, the
   palette, keys and buttons all do the same thing. Words from locales/<lang>/output.json. */

export const MODES = /** @type {const} */ (['shared', 'exclusive', 'bitperfect']);

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, settings: import('../../contracts/settings.js').Settings,
 *   t: (k: string, p?: Record<string, string | number>) => string, say: (key: string, p?: Record<string, unknown>) => void,
 *   open: () => void, close: () => void}} o
 */
export function registerOutputCommands(o) {
  const { settings: s, say } = o;
  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ c) =>
    o.commands.register({ labelKey: `output:cmd.${c.id.slice('output.'.length)}`, icon: 'output', ...c });
  /** @param {string} m */
  const setMode = (m) => {
    s.set('output.mode', m);
    if (m !== 'shared') s.set('output.native', m);
    say('output:note.mode', { mode: o.t(`output:mode.${m}`) });
    return m;
  };
  /* one click: the device is let go of at once when it goes off */
  reg({
    id: 'output.exclusive',
    toggled: () => s.get('output.mode') !== 'shared',
    run: () => setMode(s.get('output.mode') === 'shared' ? String(s.get('output.native') || 'bitperfect') : 'shared'),
  });
  reg({
    id: 'output.mode',
    run: (m) => {
      if (MODES.includes(/** @type {any} */ (m))) return setMode(String(m));
      const i = MODES.indexOf(/** @type {any} */ (s.get('output.mode')));
      return setMode(MODES[(i + 1) % MODES.length]);
    },
  });
  for (const m of MODES) reg({ id: `output.mode-${m}`, toggled: () => s.get('output.mode') === m, run: () => setMode(m) });
  reg({
    id: 'output.device',
    hidden: true,
    run: (id) => {
      const d = typeof id === 'string' && id ? id : 'default';
      s.set('output.device', d);
      say('output:note.device', { device: d });
      return d;
    },
  });
  reg({ id: 'output.signal-path', keys: ['Ctrl+Shift+O'], run: () => o.open() });
  o.commands.register({ id: 'output.close', labelKey: 'output:cmd.close', hidden: true, run: () => o.close() });
}
