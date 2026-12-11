/* The engine's own commands (B09): plain play and pause (the face keeps its toggle and seek),
   and the output device. Labels come from locales/<lang>/engine.json. */

/**
 * @param {{commands: import('../../contracts/commands.js').Commands, engine: any,
 *   i18n: import('../../contracts/i18n.js').I18n}} ctx
 */
export async function registerEngineCommands({ commands, engine, i18n }) {
  await i18n.load(['engine']);
  const reg = (/** @type {Omit<import('../../contracts/commands.js').CommandSpec, 'labelKey'>} */ s) =>
    commands.register({ labelKey: `engine:cmd.${s.id.split('.')[1]}`, ...s });
  reg({ id: 'player.play', icon: 'play', enabled: () => !!engine.current(), run: () => engine.play() });
  reg({ id: 'player.pause', icon: 'pause', run: () => engine.pause() });
  /* with an id, that device; without, the next one in the list */
  reg({
    id: 'engine.device',
    icon: 'output',
    async run(id) {
      const list = await engine.devices();
      if (typeof id !== 'string') {
        const now = list.findIndex((/** @type {any} */ d) => d.id === engine.device?.());
        id = list[(now + 1) % list.length]?.id;
      }
      if (id) await engine.setDevice(id);
      return id;
    },
  });
}
