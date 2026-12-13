/* One line per area. Add yours at the end; never reorder. */
import { registerAppIpc } from './app.js';
import { registerLogIpc } from './log.js';
import { registerSettingsIpc } from './settings.js';
import { registerKeysIpc } from './keys.js';
import { registerLibraryIpc } from './library.js';
import { registerShellIpc } from './shell.js';
import { registerDialogIpc } from './dialog.js';
import { registerDecodeIpc } from './decode.js';
import { registerLabelsIpc } from './labels.js';
import { registerThemeIpc } from './theme.js';
import { registerPlaylistsIpc } from './playlists.js';
import { registerLayoutIpc } from './layout.js';
import { registerLyricsIpc } from './lyrics.js';
import { registerMiniIpc } from './mini.js';
import { registerLyricsToolsIpc } from './lyricstools.js';
import { registerOutputIpc } from './output.js';
import { registerLooksIpc } from './looks.js';
import { registerAboutIpc } from './about.js';

export function registerIpc() {
  registerAppIpc();
  registerLogIpc();
  registerSettingsIpc();
  registerKeysIpc();
  registerLibraryIpc();
  registerShellIpc();
  registerDialogIpc();
  registerDecodeIpc();
  registerLabelsIpc();
  registerThemeIpc();
  registerPlaylistsIpc();
  registerLayoutIpc();
  registerLyricsIpc();
  registerMiniIpc();
  registerLyricsToolsIpc();
  registerOutputIpc();
  registerLooksIpc();
  registerAboutIpc();
}
