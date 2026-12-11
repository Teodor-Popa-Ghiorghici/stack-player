/* One line per area. Add yours at the end; never reorder. */
import { registerAppIpc } from './app.js';
import { registerLogIpc } from './log.js';
import { registerSettingsIpc } from './settings.js';
import { registerKeysIpc } from './keys.js';
import { registerLibraryIpc } from './library.js';

export function registerIpc() {
  registerAppIpc();
  registerLogIpc();
  registerSettingsIpc();
  registerKeysIpc();
  registerLibraryIpc();
}
