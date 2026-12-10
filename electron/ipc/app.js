import { app, ipcMain } from 'electron';

export function registerAppIpc() {
  ipcMain.on('stack:app:config', (e) => {
    e.returnValue = {
      version: app.getVersion(),
      platform: process.platform,
      testMode: process.env.STACK_TEST === '1',
    };
  });
  ipcMain.on('stack:app:quit', () => app.quit());
}
