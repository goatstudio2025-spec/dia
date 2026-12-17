const { app, BrowserWindow, ipcMain, dialog, shell, Menu, clipboard, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const SHOT_ARG = process.argv.find((a) => a.startsWith('--shot='));
const SHOT_PATH = SHOT_ARG ? SHOT_ARG.slice('--shot='.length) : null;

let mainWindow = null;
let pendingOpenFile = null;

function parseOpenArg(argv) {
  const list = argv || [];
  for (let i = 0; i < list.length; i++) {
    const a = String(list[i]);
    if (a.startsWith('--open=')) return a.slice('--open='.length);
    if (a === '--open' && list[i + 1]) return String(list[i + 1]);
  }
  return null;
}

function deliverOpenFile(filePath) {
  if (!filePath || !mainWindow) return;
  try {
    const data = fs.readFileSync(filePath, 'utf8');
    mainWindow.webContents.send('app:open-file', { filePath, data });
  } catch (err) {
    mainWindow.webContents.send('app:open-file', { filePath, error: err.message });
  }
}

pendingOpenFile = parseOpenArg(process.argv);

if (!SHOT_PATH) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', (_event, argv, workingDirectory) => {
      const openPath = parseOpenArg(argv);
      if (mainWindow) {
        if (openPath) deliverOpenFile(path.resolve(workingDirectory || process.cwd(), openPath));
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    backgroundColor: '#0a0e1c',
    title: 'Dia',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    if (!SHOT_PATH) mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });

  mainWindow.webContents.once('did-finish-load', () => {
    if (pendingOpenFile) {
      deliverOpenFile(path.resolve(pendingOpenFile));
      pendingOpenFile = null;
    }
  });

  if (SHOT_PATH) {
    mainWindow.webContents.once('did-finish-load', async () => {
      const wait = Number(process.env.SHOT_DELAY || 2200);
      await new Promise((r) => setTimeout(r, wait));
      try {
        await mainWindow.webContents.capturePage();
        await new Promise((r) => setTimeout(r, 180));
        const img = await mainWindow.webContents.capturePage();
        fs.writeFileSync(SHOT_PATH, img.toPNG());
      } catch (err) {
        console.error('shot failed', err);
      }
      app.quit();
    });
  }
}

ipcMain.handle('file:save', async (_e, opts) => {
  const { defaultPath, filters, data, encoding } = opts || {};
  const res = await dialog.showSaveDialog(mainWindow, {
    defaultPath,
    filters: filters || [{ name: 'Все файлы', extensions: ['*'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  const buf = encoding === 'base64' ? Buffer.from(data, 'base64') : Buffer.from(String(data), 'utf8');
  await fs.promises.writeFile(res.filePath, buf);
  return { canceled: false, filePath: res.filePath };
});

ipcMain.handle('clipboard:write-image', async (_e, dataUrl) => {
  try {
    const img = nativeImage.createFromDataURL(String(dataUrl || ''));
    if (img.isEmpty()) return { ok: false, error: 'empty image' };
    clipboard.writeImage(img);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('clipboard:write-text', async (_e, text) => {
  try { clipboard.writeText(String(text || '')); return { ok: true }; }
  catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('file:open', async (_e, opts) => {
  const { filters } = opts || {};
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: filters || [{ name: 'Все файлы', extensions: ['*'] }],
  });
  if (res.canceled || !res.filePaths.length) return { canceled: true };
  const filePath = res.filePaths[0];
  const data = await fs.promises.readFile(filePath, 'utf8');
  return { canceled: false, filePath, data };
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
