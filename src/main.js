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
let shownTrayHint = false;

function getIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'assets', 'icon.ico'),
    path.join(path.dirname(process.execPath || ''), 'assets', 'icon.ico'),
    path.join(__dirname, '..', 'assets', 'icon.ico'),
    path.join(process.resourcesPath || '', 'assets', 'icon.png'),
    path.join(path.dirname(process.execPath || ''), 'assets', 'icon.png'),
    path.join(__dirname, '..', 'assets', 'icon.png')
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return '';
}

function getAppNativeImage() {
  const iconPath = getIconPath();
  if (!iconPath) return nativeImage.createEmpty();
  try {
    const img = nativeImage.createFromPath(iconPath);
    if (img && !img.isEmpty()) return img;
  } catch {}
  return nativeImage.createEmpty();
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function hideToTray() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.hide();
  if (!shownTrayHint && tray && process.platform === 'win32') {
    shownTrayHint = true;
    try {
      const hasTimer = !!(engine.timer && engine.timer.enabled);
      const isConn = engine.status === 'connected' || engine.status === 'connecting';
      const content = isConn && hasTimer
        ? 'اتصال الـ VPN والمؤقت ما زالا يعملان بالخلفية. اضغط على أيقونة VPN PRO بجانب الساعة لإعادة الفتح أو الإنهاء الكامل.'
        : isConn
          ? 'اتصال الـ VPN ما زال نشطاً في الخلفية. اضغط على أيقونة VPN PRO بجانب الساعة للفتح أو الإيقاف.'
          : hasTimer
            ? 'المؤقت والجدولة ما زالا يعملان في الخلفية. اضغط على أيقونة VPN PRO بجانب الساعة للفتح في أي وقت.'
            : 'VPN PRO يعمل بالخلفية بجانب الساعة. اضغط على أيقونة التطبيق لإعادة الفتح أو الإنهاء الكامل.';
      tray.displayBalloon({ title: 'VPN PRO يعمل بالخلفية', content, iconType: 'info' });
    } catch {}
  }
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

  const t = state && state.timer && state.timer.enabled ? state.timer : null;
  let timerLine = '';
  if (t) {
    if (t.type === 'duration' && t.endsAt) {
      const remMins = Math.max(1, Math.ceil((t.endsAt - Date.now()) / 60000));
      timerLine = t.action === 'connect'
        ? `المؤقت: تشغيل بعد ~${remMins}د`
        : `المؤقت: إيقاف بعد ~${remMins}د`;
    } else if (t.type === 'window') {
      timerLine = `جدولة: ${t.startTime} ← ${t.endTime}`;
    }
  }

  tray.setToolTip(`VPN PRO — ${statusText}${timerLine ? ' | ' + timerLine : ''}`);
  const menuItems = [
    { label: `VPN PRO — ${statusText}`, enabled: false }
  ];
  if (timerLine) {
    menuItems.push({ label: timerLine, enabled: false });
  }
  menuItems.push(
    { type: 'separator' },
    {
      label: 'فتح VPN PRO',
      click: () => showMainWindow()
    },
    connected
      ? {
          label: 'فصل الـ VPN',
          click: () => { engine.disconnect().catch(() => {}); }
        }
      : {
          label: 'اتصال سريع بالأسرع تلقائياً',
          click: () => { engine.connectFastest().catch(() => {}); }
        }
  );
  if (t) {
    menuItems.push({
      label: 'إلغاء المؤقت النشط',
      click: () => { engine.cancelTimer(); }
    });
  }
  menuItems.push(
    { type: 'separator' },
    {
      label: 'إنهاء كامل وإيقاف الـ VPN',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  );
  tray.setContextMenu(Menu.buildFromTemplate(menuItems));
}

function createTray() {
  let img = getAppNativeImage();
  if (!img.isEmpty()) {
    img = img.resize({ width: 16, height: 16 });
  }
  tray = new Tray(img);
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
  updateTrayMenu(engine.getView());
}

function createWindow() {
  const iconImg = getAppNativeImage();
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    show: false,
    backgroundColor: '#0b1120',
    title: 'VPN PRO',
    ...(!iconImg.isEmpty() ? { icon: iconImg } : {}),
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
      hideToTray();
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
      hideToTray();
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
        title: 'اختر ملفاً أو عدة ملفات WireGuard (.conf أو .zip) دفعة واحدة — اضغط Ctrl+A لتحديد الكل',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'WireGuard Configs & ZIP (.conf, .zip)', extensions: ['conf', 'zip'] },
          { name: 'WireGuard Config (.conf)', extensions: ['conf'] },
          { name: 'ZIP Archive (.zip)', extensions: ['zip'] }
        ]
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

  handle('vpn:importFolder', async () => {
    try {
      const pick = await dialog.showOpenDialog(mainWindow, {
        title: 'اختر مجلداً يحتوي على ملفات WireGuard (.conf أو .zip) لاستيرادها كلها دفعة واحدة',
        properties: ['openDirectory']
      });
      if (pick.canceled || !pick.filePaths.length) {
        return { ok: false, canceled: true, state: engine.getView() };
      }
      const res = engine.importFolder(pick.filePaths[0]);
      return { ok: true, ...res, state: engine.getView() };
    } catch (e) {
      return { ok: false, error: e.message || 'فشل استيراد المجلد.', state: engine.getView() };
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

let lastTrayRemMin = -1;
engine.on('stats', (stats) => {
  sendToWindow('vpn-stats', stats);
  if (engine.timer && engine.timer.enabled && engine.timer.type === 'duration' && engine.timer.endsAt) {
    const m = Math.max(0, Math.ceil((engine.timer.endsAt - Date.now()) / 60000));
    if (m !== lastTrayRemMin) {
      lastTrayRemMin = m;
      updateTrayMenu(engine.getView());
    }
  } else if (lastTrayRemMin !== -1) {
    lastTrayRemMin = -1;
  }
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
