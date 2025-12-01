const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');

let backend;
let quitting = false;
const HEALTH_URL = 'http://127.0.0.1:5050/health';

function log(...args) {
  try {
    const line = `[${new Date().toISOString()}] ${args.join(' ')}\n`;
    const logFile = path.join(app.getPath('userData'), 'app.log');
    fs.appendFileSync(logFile, line);
  } catch {}
  console.log(...args);
}

function waitFor(url, tries = 200, delay = 150) {
  return new Promise((resolve, reject) => {
    let n = 0;
    const ping = () => {
      n++;
      http.get(url, res => {
        if (res.statusCode === 200) return resolve();
        if (n < tries) return setTimeout(ping, delay);
        reject(new Error(`Health not ready (status ${res.statusCode})`));
      }).on('error', () => {
        if (n < tries) return setTimeout(ping, delay);
        reject(new Error('Backend not up'));
      });
    };
    ping();
  });
}

function getBackendPath() {
  const binName = process.platform === 'win32' ? 'soft3888_backend.exe' : 'soft3888_backend';
  if (app.isPackaged) {
    // We ship the entire PyInstaller dist folder under Resources/backend/
    return path.join(process.resourcesPath, 'backend', binName);
  } else {
    // DEV: adjust if your repo differs (you said src/desktop-shell)
    return path.resolve(__dirname, '../backend/dist', binName);
    // If yours is ../backend/dist, switch to: path.resolve(__dirname, '../backend/dist', binName);
  }
}

function attachCloseBehavior(win) {
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      app.quit(); // triggers before-quit
    }
  });
}

async function createWindow() {
  const binPath = getBackendPath();
  const binDir  = path.dirname(binPath);

  if (!fs.existsSync(binPath)) {
    const msg = `Backend binary not found at:\n${binPath}\n\nRebuild backend and ensure the entire dist/ is bundled.`;
    log(msg);
    dialog.showErrorBox('Startup error', msg);
    throw new Error(msg);
  }

  // Use a writable storage root in userData (prevents "permission denied" inside .app)
  const userData = app.getPath('userData');
  const storageRoot = path.join(userData, 'storage');
  const env = {
    ...process.env,
    // Point your app’s config at writable locations:
    STORAGE_PATH: storageRoot,
    UPLOAD_FOLDER: path.join(storageRoot, 'images', 'original'),
    CONVERTED_FOLDER: path.join(storageRoot, 'images', 'converted'),
    MASKS_FOLDER: path.join(storageRoot, 'masks'),
    PATCHES_FOLDER: path.join(storageRoot, 'patches'),
  };
  // Help dyld find bundled libs (macOS)
  if (process.platform === 'darwin') {
    env.DYLD_LIBRARY_PATH = binDir + (process.env.DYLD_LIBRARY_PATH ? (':' + process.env.DYLD_LIBRARY_PATH) : '');
  }
  // On Linux, you’d use LD_LIBRARY_PATH similarly.

  // Make sure the binary is executable on macOS/Linux
  try {
    if (process.platform !== 'win32') fs.chmodSync(binPath, 0o755);
  } catch (e) {
    log('chmod warning:', e.message);
  }

  log('Spawning backend:', binPath, 'cwd=', binDir, 'storageRoot=', storageRoot);
  backend = spawn(binPath, [], { stdio: 'pipe', cwd: binDir, env });

  backend.on('error', (e) => log('Failed to start backend:', String(e)));
  backend.stdout?.on('data', d => log('[backend stdout]', String(d).trim()));
  backend.stderr?.on('data', d => log('[backend stderr]', String(d).trim()));
  backend.on('exit', (code, signal) => log('Backend exited', `code=${code}`, `signal=${signal}`));

  // Wait for Flask to be healthy
  try {
    await waitFor(HEALTH_URL);
  } catch (e) {
    const msg = `Backend failed to become healthy.\n\n${e.message}\n\nSee log:\n${path.join(userData, 'app.log')}`;
    log(msg);
    dialog.showErrorBox('Backend did not start', msg);
    throw e;
  }

  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    webPreferences: { contextIsolation: true }
  });
  attachCloseBehavior(win);
  await win.loadURL('http://127.0.0.1:5050/');
}

app.whenReady().then(createWindow);

// Kill backend before app exits
app.on('before-quit', () => {
  quitting = true;
  try {
    if (backend) {
      if (process.platform === 'win32') backend.kill();
      else process.kill(backend.pid, 'SIGTERM');
      backend = null;
    }
  } catch (e) {
    log('Error killing backend:', e.message);
  }
});

// Quit app on last window closed (macOS too)
app.on('window-all-closed', () => {
  app.quit();
});
