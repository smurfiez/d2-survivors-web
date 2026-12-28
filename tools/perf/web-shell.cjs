// The website in the desktop app's own Electron, for tools/perf/desktop.ts (HOR-466): the same Chromium, window and
// switches as desktop/main.ts (the high-performance GPU, no blocking of WebGL after a GPU reset, no background
// throttling), but the game comes over HTTPS from tools/perf/serve.ts as the site serves it (WebP, hashed URLs, the
// browser's cache) instead of app:// from a data folder. What differs from the app is then only how the files come.
//   D2S_URL=https://127.0.0.1:24990/?class=sorceress D2S_USER_DATA=<folder> electron web-shell.cjs
const { app, BrowserWindow, screen } = require('electron');

app.setName('D2 Survivors web shell');
app.setPath('userData', process.env.D2S_USER_DATA);
app.disableDomainBlockingFor3DAPIs();
app.commandLine.appendSwitch('force_high_performance_gpu');
// serve.ts's throwaway certificate, on this machine only.
app.on('certificate-error', (event, _contents, url, _error, _certificate, callback) => {
  const local = new URL(url).hostname === '127.0.0.1';
  if (local) event.preventDefault();
  callback(local);
});
app.on('window-all-closed', () => app.quit());

app.whenReady().then(() => {
  const { height } = screen.getPrimaryDisplay().workAreaSize;
  const h = Math.max(600, Math.min(960, Math.round(height * 0.9)));
  const win = new BrowserWindow({
    width: Math.round((h * 4) / 3),
    height: h,
    useContentSize: true,
    backgroundColor: '#000000',
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  win.once('ready-to-show', () => win.show());
  void win.loadURL(process.env.D2S_URL);
});
