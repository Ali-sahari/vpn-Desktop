'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } = require('electron');
const { VpnEngine } = require('./vpn-engine');
const { relaunchElevated } = require('./split-tunnel');

// Single-instance lock
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

const engine = new VpnEngine();
let mainWindow = null;
let tray = null;
let isQuitting = false;
let shuttingDown = false;

function getIconPath() {
  const p = path.join(__dirname, '..', 'assets', 'icon.png');
  return fs.existsSync(p) ? p : '';
}

function sendToWindow(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    try {
      mainWindow.webContents.send(channel, payload);
    } catch {}
  }
}

function updateTrayMenu(state) {
  if (!tray) return;
  const connected = state && (state.status === 'connected' || state.status === 'connecting' || state.status === 'reconnecting');
  const activeProf = connected && state.profiles
    ? state.profiles.find(p => p.id === state.activeProfileId)
    : null;
  const statusText = state && state.status === 'connected'
    ? `متصل · ${activeProf ? activeProf.name : 'VPN'}`
    : state && state.status === 'connecting'
      ? 'جاري الاتصال...'
      : state && state.status === 'reconnecting'
        ? 'جاري إعادة الاتصال...'
        : 'غير متصل';

  tray.setToolTip(`درع VPN — ${statusText}`);
  const menu = Menu.buildFromTemplate([
    { label: `درع VPN — ${statusText}`, enabled: false },
    { type: 'separator' },
    connected
      ? {
          label: 'فصل الاتصال',
          click: () => { engine.disconnect().catch(() => {}); }
        }
      : {
          label: 'اتصال بالأسرع تلقائياً',
          click: () => { engine.connectFastest().catch(() => {}); }
        },
    {
      label: 'فتح النافذة',
      click: () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    { type: 'separator' },
    {
      label: 'خروج نهائي',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  const iconPath = getIconPath();
  let img;
  if (iconPath) {
    img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  } else {
    img = nativeImage.createEmpty();
  }
  tray = new Tray(img);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  updateTrayMenu(engine.getView());
}

function createWindow() {
  const iconPath = getIconPath();
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    show: false,
    backgroundColor: '#0b1120',
    title: 'درع VPN',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: false
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!String(url).startsWith('file://')) e.preventDefault();
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && engine.settings.minimizeToTray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function assertSender(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error('Unauthorized IPC sender');
  }
}

function registerIpc() {
  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (event, ...args) => {
      assertSender(event);
      return await fn(...args);
    });
  };

  // Window & System
  handle('win:min', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  });

  handle('win:max', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { maximized: false };
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return { maximized: mainWindow.isMaximized() };
  });

  handle('win:close', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (engine.settings.minimizeToTray) {
      mainWindow.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });

  handle('win:quit', () => {
    isQuitting = true;
    app.quit();
  });

  handle('sys:openExternal', async (url) => {
    const s = String(url || '').trim();
    if (!/^https?:\/\//i.test(s)) {
      return { ok: false, error: 'يُسمح فقط بروابط HTTP/HTTPS.' };
    }
    await shell.openExternal(s);
    return { ok: true };
  });

  handle('sys:relaunchAsAdmin', async () => {
    try {
      await engine.shutdown();
      const ok = relaunchElevated(app.getAppPath());
      if (ok) {
        isQuitting = true;
        setTimeout(() => app.exit(0), 250);
      }
      return { ok };
    } catch (e) {
      return { ok: false, error: e.message || 'تعذّر إعادة التشغيل كمسؤول.' };
    }
  });

  // State
  handle('vpn:getState', () => engine.getView());

  // Connection & Routing
  handle('vpn:connect', async (profileId) => {
    try {
      const id = profileId ? String(profileId).slice(0, 64) : undefined;
      await engine.connect(id);
      return { ok: true, state: engine.getView() };
    } catch (e) {
      return { ok: false, requiresService: !!e.requiresService, error: e.message || 'فشل الاتصال.', state: engine.getView() };
    }
  });

  handle('vpn:disconnect', async () => {
    await engine.disconnect();
    return { ok: true, state: engine.getView() };
  });

  handle('vpn:connectFastest', async (opts) => {
    try {
      const safeOpts = opts && typeof opts === 'object'
        ? {
            code: opts.code ? String(opts.code).slice(0, 16) : undefined,
            kind: opts.kind ? String(opts.kind).slice(0, 16) : undefined
          }
        : {};
      const profile = await engine.connectFastest(safeOpts);
      return { ok: true, profile, state: engine.getView() };
    } catch (e) {
      return { ok: false, requiresService: !!e.requiresService, error: e.message || 'فشل الاتصال بالأسرع.', state: engine.getView() };
    }
  });

  handle('vpn:setRoutingMode', async (mode) => {
    try {
      const res = await engine.setRoutingMode(String(mode || ''));
      return { ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'تعذّر تغيير وضع التوجيه.', state: engine.getView() };
    }
  });

  // Servers / Imports
  handle('vpn:importFiles', async () => {
    try {
      const pick = await dialog.showOpenDialog(mainWindow, {
        title: 'استيراد ملفات WireGuard (.conf)',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'WireGuard Config', extensions: ['conf'] }]
      });
      if (pick.canceled || !pick.filePaths.length) {
        return { ok: false, canceled: true, state: engine.getView() };
      }
      const res = engine.importConfPaths(pick.filePaths);
      return { ok: true, ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل الاستيراد.', state: engine.getView() };
    }
  });

  handle('vpn:importConfTexts', async (items) => {
    try {
      const res = engine.importConfTexts(items);
      if (!res.added.length && res.errors.length && !res.skipped) {
        return { ok: false, ...res, error: res.errors[0], state: engine.getView() };
      }
      return { ok: true, ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل استيراد الملفات.', state: engine.getView() };
    }
  });

  handle('vpn:scanDownloads', async () => {
    try {
      const res = engine.scanDownloadsConfs();
      return { ok: true, ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'تعذّر فحص مجلد التنزيلات.', state: engine.getView() };
    }
  });

  handle('vpn:importUri', async (uriText) => {
    try {
      const text = String(uriText || '').slice(0, 200000);
      if (!text.trim()) return { ok: false, error: 'الرجاء لصق رابط واحد على الأقل.', state: engine.getView() };
      const res = engine.importUris(text);
      if (!res.added.length && res.errors.length) {
        return { ok: false, ...res, error: res.errors[0], state: engine.getView() };
      }
      return { ok: true, ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل استيراد الرابط.', state: engine.getView() };
    }
  });

  handle('vpn:addWarp', async () => {
    try {
      const profile = await engine.addWarp();
      return { ok: true, profile, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل تسجيل Cloudflare WARP.', state: engine.getView() };
    }
  });

  handle('vpn:toggleFavorite', async (profileId) => {
    try {
      engine.toggleFavorite(String(profileId || '').slice(0, 64));
      return { ok: true, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message, state: engine.getView() };
    }
  });

  handle('vpn:renameProfile', async (profileId, name) => {
    try {
      engine.renameProfile(String(profileId || '').slice(0, 64), String(name || ''));
      return { ok: true, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message, state: engine.getView() };
    }
  });

  handle('vpn:deleteProfile', async (profileId) => {
    try {
      await engine.deleteProfile(String(profileId || '').slice(0, 64));
      return { ok: true, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message, state: engine.getView() };
    }
  });

  // Probing & Diagnostics
  handle('vpn:probe', async (profileId, deep) => {
    try {
      const probe = await engine.probe(String(profileId || '').slice(0, 64), !!deep);
      return { ok: true, probe, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل فحص السيرفر.', state: engine.getView() };
    }
  });

  handle('vpn:autoProbe', async (force) => {
    try {
      const res = await engine.autoProbe(!!force);
      return { ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل تحديث السيرفرات.', state: engine.getView() };
    }
  });

  handle('vpn:diagnostics', async () => {
    try {
      return await engine.diagnostics();
    } catch (e) {
      return { ok: false, direct: { ok: false, ip: '', loc: '', colo: '', ms: 0, error: e.message }, vpn: null, checks: [] };
    }
  });

  // Per-App Split Tunneling
  handle('apps:scan', async () => {
    const apps = await engine.refreshApps();
    const state = engine.getView();
    return { ok: true, apps, isAdmin: state.isAdmin, state };
  });

  handle('apps:pickExe', async () => {
    try {
      const pick = await dialog.showOpenDialog(mainWindow, {
        title: 'اختر برنامجاً (.exe) لتمريره عبر الـ VPN',
        properties: ['openFile'],
        filters: [{ name: 'Windows Executable', extensions: ['exe'] }]
      });
      if (pick.canceled || !pick.filePaths.length) {
        return { ok: false, canceled: true, state: engine.getView() };
      }
      const added = await engine.addCustomApp(pick.filePaths[0]);
      return { ok: true, app: added, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل إضافة البرنامج.', state: engine.getView() };
    }
  });

  handle('apps:toggle', async (appId, selected) => {
    try {
      await engine.toggleApp(String(appId || '').slice(0, 64), typeof selected === 'boolean' ? selected : undefined);
      return { ok: true, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message, state: engine.getView() };
    }
  });

  handle('apps:removeCustom', async (appId) => {
    try {
      await engine.removeCustomApp(String(appId || '').slice(0, 64));
      return { ok: true, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message, state: engine.getView() };
    }
  });

  handle('apps:launch', async (appId) => {
    try {
      const res = await engine.launchAppViaVpn(String(appId || '').slice(0, 64));
      return { ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'تعذّر تشغيل البرنامج عبر الـ VPN.', state: engine.getView() };
    }
  });

  // Timer & Schedule
  handle('timer:set', async (cfg) => {
    try {
      await engine.setTimer(cfg);
      return { ok: true, state: engine.getView() };
    } catch (e) {
      return { ok: false, requiresService: !!e.requiresService, error: e.message || 'فشل حفظ المؤقت.', state: engine.getView() };
    }
  });

  handle('timer:cancel', async () => {
    engine.cancelTimer();
    return { ok: true, state: engine.getView() };
  });

  // Settings
  handle('settings:update', async (patch) => {
    try {
      const res = await engine.updateSettings(patch);
      return { ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل تحديث الإعدادات.', state: engine.getView() };
    }
  });

  // Official Windows Service Mode (install once -> zero UAC forever!)
  handle('sys:installService', async () => {
    try {
      const res = await engine.installVpnService();
      return { ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل تثبيت خدمة الخلفية.', state: engine.getView() };
    }
  });

  handle('sys:uninstallService', async () => {
    try {
      const res = await engine.uninstallVpnService();
      return { ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل إزالة خدمة الخلفية.', state: engine.getView() };
    }
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

engine.on('state', (state) => {
  sendToWindow('vpn-state', state);
  updateTrayMenu(state);
});

engine.on('stats', (stats) => {
  sendToWindow('vpn-stats', stats);
});

engine.on('toast', (toast) => {
  sendToWindow('vpn-toast', toast);
});

app.whenReady().then(async () => {
  app.setAppUserModelId('com.deraa.vpn');
  registerIpc();
  createWindow();
  createTray();
  await engine.init();
});

async function gracefulExit() {
  if (shuttingDown) return;
  shuttingDown = true;
  try { await engine.shutdown(); } catch {}
}

app.on('before-quit', async (e) => {
  if (!shuttingDown) {
    e.preventDefault();
    isQuitting = true;
    await gracefulExit();
    app.exit(0);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !engine.settings.minimizeToTray) {
    app.quit();
  }
});

process.on('SIGINT', async () => {
  await gracefulExit();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await gracefulExit();
  process.exit(0);
});
