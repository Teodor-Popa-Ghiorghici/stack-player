import { registerOpenIpc } from '../open.js';
import { registerShellIpc as registerWindowIpc } from '../shell.js';

/* stack:shell:* channels: open requests, prefs, window controls, session flush */
export function registerShellIpc() {
  registerOpenIpc();
  registerWindowIpc();
}
