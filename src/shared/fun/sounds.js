/* Interface sounds (B26): a short synthesised blip per kind of action, never a sample file.
   Which commands sound, and how: transport a soft click, toggles up or down by state,
   navigation a tick; ids not listed stay silent (typing, scrolling, hidden helpers). */

/** @typedef {{hz: number, ms: number, wave: OscillatorType, to?: number}} Blip */

/** @type {Record<string, Blip>} */
export const BLIPS = {
  click: { hz: 1200, ms: 18, wave: 'square' },
  on: { hz: 660, ms: 45, wave: 'triangle', to: 990 },
  off: { hz: 990, ms: 45, wave: 'triangle', to: 660 },
  tick: { hz: 2400, ms: 8, wave: 'sine' },
  open: { hz: 440, ms: 60, wave: 'sine', to: 880 },
};

/** @param {string} id a command id @param {boolean | undefined} toggled its state after running, if it has one */
export function blipFor(id, toggled) {
  if (/^player\.(toggle|play|pause|stop|next|prev|seek)/.test(id)) return BLIPS.click;
  if (toggled === true) return BLIPS.on;
  if (toggled === false) return BLIPS.off;
  if (/^(library\.(show|back|nav)|face\.tab|layout\.preset)/.test(id)) return BLIPS.tick;
  if (/^(dialog\.|analysis\.show|nowplaying\.theater|fun\.big-screen|palette\.)/.test(id)) return BLIPS.open;
  return null;
}
