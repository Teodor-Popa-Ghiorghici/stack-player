/* Electron entry used only by the observe harness: loads the contact-sheet HTML from
   disk in an offscreen window, sizes it to its content and writes one PNG.
   argv: <html file> <png out>. Never part of the app; touches no profile but a temp one. */
const { app, BrowserWindow } = require('electron');
const { writeFileSync, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const [html, out] = process.argv.slice(-2);
app.setPath('userData', mkdtempSync(join(tmpdir(), 'stack-sheet-')));
app.commandLine.appendSwitch('no-proxy-server');
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 100,
    show: false,
    webPreferences: { offscreen: true, sandbox: true, javascript: true },
  });
  win.webContents.session.webRequest.onBeforeRequest((d, cb) =>
    cb({ cancel: !/^(file|data|devtools):/.test(d.url) }),
  );
  try {
    await win.loadFile(html);
    await win.webContents.executeJavaScript(
      'Promise.all([...document.images].map(i => i.decode().catch(() => {})))',
    );
    const h = await win.webContents.executeJavaScript('document.documentElement.scrollHeight');
    win.setContentSize(1280, Math.min(Math.ceil(h), 16000));
    await new Promise((r) => setTimeout(r, 300));
    const img = await win.webContents.capturePage();
    writeFileSync(out, img.toPNG());
    app.exit(0);
  } catch (e) {
    console.error(String(e));
    app.exit(1);
  }
});
