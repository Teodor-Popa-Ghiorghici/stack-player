/* Portable mode: a file named "portable" beside the executable keeps every setting,
   log and the library in ./data next to it, so the app runs from a USB stick and
   leaves nothing in the OS profile. No Electron imports: tested under plain Node. */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * The folder that holds the "portable" marker. electron-builder's Windows portable
 * .exe unpacks itself to a temp folder and passes the real one in
 * PORTABLE_EXECUTABLE_DIR; an AppImage passes its own path in APPIMAGE; an unpackaged
 * run uses the repo root.
 * @param {{env: Record<string, string | undefined>, execPath: string, packaged: boolean, root: string}} o
 */
export function portableBase({ env, execPath, packaged, root }) {
  if (!packaged) return root;
  if (env.PORTABLE_EXECUTABLE_DIR) return env.PORTABLE_EXECUTABLE_DIR;
  /* only when this executable is the AppImage's own payload, not when the deb was
     started from inside some other AppImage that leaked its variables */
  if (env.APPIMAGE && env.APPDIR && execPath.startsWith(env.APPDIR)) return dirname(env.APPIMAGE);
  return dirname(execPath);
}

/**
 * @param {{env: Record<string, string | undefined>, base: string, appData: string, name: string, exists?: (p: string) => boolean}} o
 * @returns {{dir: string, portable: boolean}}
 */
export function pickUserData({ env, base, appData, name, exists = existsSync }) {
  if (env.STACK_USER_DATA) return { dir: env.STACK_USER_DATA, portable: false };
  if (exists(join(base, 'portable'))) return { dir: join(base, 'data'), portable: true };
  return { dir: join(appData, name), portable: false };
}
