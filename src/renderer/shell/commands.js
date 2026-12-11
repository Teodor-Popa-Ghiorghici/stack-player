/* The shell's commands. Transport ones (shell.play ...) stand in until the player area
   registers player.*; media keys and the tray prefer player.* when it exists. */

/** @param {any} ctx  the composition root's ctx @param {{getVolume: () => number, setVolume: (v: number) => void}} vol */
export function registerShellCommands(ctx, vol) {
  const { commands, engine, settings, bridge } = ctx;
  const q = engine.queue;
  /** @type {import('../../contracts/commands.js').CommandSpec[]} */
  const specs = [
    { id: 'shell.play', labelKey: 'shell:cmd.play', run: () => engine.play() },
    { id: 'shell.pause', labelKey: 'shell:cmd.pause', run: () => engine.pause() },
    {
      id: 'shell.toggle',
      labelKey: 'shell:cmd.toggle',
      run: () => (engine.state() === 'playing' ? engine.pause() : engine.play()),
    },
    { id: 'shell.next', labelKey: 'shell:cmd.next', run: () => q.next() },
    { id: 'shell.prev', labelKey: 'shell:cmd.prev', run: () => q.prev() },
    {
      id: 'shell.stop',
      labelKey: 'shell:cmd.stop',
      run: () => {
        engine.pause();
        engine.seek(0);
      },
    },
    {
      id: 'shell.seek',
      labelKey: 'shell:cmd.seek',
      run: (/** @type {unknown} */ s) => typeof s === 'number' && engine.seek(s),
    },
    {
      id: 'shell.volume',
      labelKey: 'shell:cmd.volume',
      run: (/** @type {unknown} */ v) =>
        typeof v === 'number' ? vol.setVolume(v) : vol.getVolume(),
    },
    {
      id: 'shell.minimize',
      labelKey: 'shell:cmd.minimize',
      run: () => bridge.shell?.window('minimize'),
    },
    {
      id: 'shell.maximize',
      labelKey: 'shell:cmd.maximize',
      run: () => bridge.shell?.window('maximize'),
    },
    { id: 'shell.close', labelKey: 'shell:cmd.close', run: () => bridge.shell?.window('close') },
    toggle('shell.close-to-tray', 'closeToTray', 'app.closeToTray', true, false),
    toggle('shell.frameless', 'frameless', 'app.frame', 'frameless', 'native'),
    toggle('shell.global-media-keys', 'globalMediaKeys', 'app.mediaKeys', 'global', 'os'),
    toggle(
      'shell.enqueue-while-running',
      'openWhileRunning',
      'app.openWhileRunning',
      'enqueue',
      'play',
    ),
  ];
  for (const s of specs) commands.register(s);

  /**
   * An on/off command over a two-valued setting.
   * @param {string} id @param {string} label @param {string} key @param {unknown} on @param {unknown} off
   * @returns {import('../../contracts/commands.js').CommandSpec}
   */
  function toggle(id, label, key, on, off) {
    return {
      id,
      labelKey: `shell:cmd.${label}`,
      toggled: () => settings.get(key) === on,
      run: (/** @type {unknown} */ v) =>
        settings.set(key, (typeof v === 'boolean' ? v : settings.get(key) !== on) ? on : off),
    };
  }
}
