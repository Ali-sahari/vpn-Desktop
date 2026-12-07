'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile, execFileSync } = require('child_process');

let electronApp = null;
try { electronApp = require('electron').app || null; } catch {}

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const ROAMING_APP_DATA = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const PROGRAM_FILES = process.env.ProgramFiles || 'C:\\Program Files';
const PROGRAM_FILES_X86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

const CHROMIUM_EXES = new Set([
  'chrome.exe', 'msedge.exe', 'brave.exe', 'vivaldi.exe', 'opera.exe',
  'opera_gx.exe', 'chromium.exe', 'arc.exe', 'thorium.exe', 'browser.exe', 'yandex.exe'
]);

const ELECTRON_EXES = new Set([
  'antigravity.exe', 'code.exe', 'cursor.exe', 'windsurf.exe', 'discord.exe',
  'spotify.exe', 'accounts-dashboard.exe', 'slack.exe', 'notion.exe',
  'obsidian.exe', 'postman.exe', 'insomnia.exe', 'githubdesktop.exe', 'figma.exe'
]);

const IGNORE_EXE_RE = /(?:^(?:unins\d*|uninstall|uninst|setup|install|installer|update|updater|autoupdate|crash|crashpad|crashhandler|helper|elevat|service|daemon|agent|broker|conhost|cmd|powershell|pwsh|msiexec|rundll32|regsvr32|dllhost|svchost|explorer|taskmgr|searchhost|runtimebroker|sihost|ctfmon|dwm|csrss|wininit|lsass|services|smss|fontdrvhost|spoolsv|wmiprvse|audiodg|smartscreen|securityhealth|defender|msmpeng|nissrv|deraa-vpn|wireproxy|sing-box|squirrel|vcredist|dxsetup|ndp\d+|java|javaw|node|python|pythonw|git-bash|mintty|sh|bash|chrome_proxy|fzsftp|fzputtygen|skypeserver|skypesrv|gldriverquery|steamwebhelper|steamerrorreporter|steamservice|steamxboxutil|streaming_client|write_mini_dump|vulkaninfo|dxcpl|createdump|dotnet|csc|msbuild|devenv\.com|wdexpress|vswhere|vshost|rg|fd|esbuild|git|ssh|scp|sftp|gpg|curl|wget|tar|gzip|7z|7za|7zg|rar|unrar|code-tunnel)\.exe$|(?:unins|setup|installer|updater|crash|reporter|webview2|helper|service|daemon|broker|elevat|handler|proxy|monitor|watchdog|trayhelper|bootstrap|redist|repair|patcher|anticheat|battleye|easyanticheat|minidump|diag|telemetry|cleanup|migrator|remover|stub|adminserver|appce).*\.exe$)/i;
const IGNORE_NAME_RE = /\b(uninstall|إزالة|تثبيت|updater|crash\s*report|redistributable|runtime|sdk|driver|documentation|manual|readme|help|release notes|website|license|command prompt|developer powershell|webview2|error\s*report|service\s*host|helper|bootstrapper)\b/i;
const IGNORE_PATH_RE = /^([a-z]:\\windows\\|\\windows\\|.*\\windowsapps\\microsoft\.vclibs|.*\\windowsapps\\microsoft\.ui\.|.*\\windowsapps\\microsoft\.net\.)/i;

const iconCache = new Map();

function categorizeApp(name, exeName) {
  const s = (String(name || '') + ' ' + String(exeName || '')).toLowerCase();
  if (/(chrome|edge|firefox|brave|opera|vivaldi|arc\b|tor\s*browser|waterfox|librewolf|zen\b|chromium|floorp|yandex|maxthon|browser|متصفح)/.test(s)) return 'browser';
  if (/(antigravity|visual studio|\bvs\s*code|\bcode\.exe|cursor|windsurf|jetbrains|intellij|webstorm|pycharm|phpstorm|rider|clion|goland|android studio|github|gitkraken|postman|insomnia|docker|filezilla|winscp|putty|termius|dbeaver|mysql|pgadmin|xampp|laragon|accounts-dashboard|sublime|notepad\+\+|warp\.exe|terminal|sourcetree|wireshark|fiddler|charles)/.test(s)) return 'dev';
  if (/(telegram|whatsapp|discord|slack|zoom|teams|skype|viber|signal|element|messenger|wechat|line\.exe|thunderbird|outlook|mail)/.test(s)) return 'chat';
  if (/(spotify|vlc|premiere|afterfx|after effects|photoshop|illustrator|audition|media encoder|adobe|lightroom|obs64|obs32|obs studio|capcut|audacity|blender|davinci|resolve|potplayer|mpv|filmora|handbrake|figma|canva|krita|gimp|inkscape|itunes|music|video)/.test(s)) return 'media';
  if (/(steam|epicgames|epic games|riot|valorant|league|battle\.net|blizzard|ubisoft|ea\s*desktop|eadesktop|origin|gog\s*galaxy|minecraft|roblox|xbox|playnite|geforce|overwolf|curseforge|itch|razer|logitech\s*g)/.test(s)) return 'game';
  return 'other';
}

function makeAppId(exeName) {
  const base = String(exeName || '').toLowerCase().replace(/\.exe$/i, '');
  const known = {
    'antigravity': 'antigravity',
    'chrome': 'chrome',
    'msedge': 'edge',
    'brave': 'brave',
    'firefox': 'firefox',
    'code': 'vscode',
    'cursor': 'cursor',
    'telegram': 'telegram',
    'discord': 'discord',
    'whatsapp': 'whatsapp',
    'spotify': 'spotify',
    'steam': 'steam',
    'accounts-dashboard': 'accounts-dashboard'
  };
  if (known[base]) return known[base];
  const slug = base.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24);
  const hash = crypto.createHash('sha1').update(base).digest('hex').slice(0, 6);
  return `app_${slug || 'x'}_${hash}`;
}

function cleanDisplayName(name, exeName) {
  let n = String(name || '').trim();
  n = n.replace(/\s*\(64-bit\)|\s*\(x64\)|\s*\(x86\)|\s*\(32-bit\)|\s*\(User\)/gi, '').trim();
  const exeLower = String(exeName || '').toLowerCase();
  const friendlyMap = {
    'wps.exe': 'WPS Office',
    'chrome.exe': 'Google Chrome',
    'msedge.exe': 'Microsoft Edge',
    'firefox.exe': 'Mozilla Firefox',
    'brave.exe': 'Brave Browser',
    'opera.exe': 'Opera Browser',
    'vivaldi.exe': 'Vivaldi Browser',
    'code.exe': 'Visual Studio Code',
    'antigravity.exe': 'Antigravity',
    'antigravity ide.exe': 'Antigravity IDE',
    'cursor.exe': 'Cursor',
    'telegram.exe': 'Telegram',
    'whatsapp.exe': 'WhatsApp',
    'discord.exe': 'Discord',
    'steam.exe': 'Steam',
    'spotify.exe': 'Spotify',
    'outlook.exe': 'Microsoft Outlook',
    'accounts-dashboard.exe': 'Accounts Dashboard'
  };
  if (friendlyMap[exeLower]) return friendlyMap[exeLower];
  if (!n || n.length <= 2 || /^\{[0-9a-f\-]+\}$/i.test(n)) {
    n = String(exeName || '').replace(/\.exe$/i, '');
    n = n.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }
  return n.slice(0, 64);
}

function findLatestSubdirExe(baseDir, prefix, exeName) {
  try {
    if (!fs.existsSync(baseDir)) return '';
    const dirs = fs.readdirSync(baseDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && d.name.toLowerCase().startsWith(prefix.toLowerCase()))
      .map(d => d.name).sort().reverse();
    for (const d of dirs) {
      const cand = path.join(baseDir, d, exeName);
      if (fs.existsSync(cand)) return cand;
    }
  } catch {}
  return '';
}

function getKnownAppsCatalog() {
  return [
    { id: 'antigravity', name: 'Antigravity', exeName: 'Antigravity.exe', category: 'dev', paths: [
      path.join(LOCAL_APP_DATA, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(LOCAL_APP_DATA, 'Antigravity', 'Antigravity.exe'),
      path.join(PROGRAM_FILES, 'Antigravity', 'Antigravity.exe')
    ]},
    { id: 'chrome', name: 'Google Chrome', exeName: 'chrome.exe', category: 'browser', paths: [
      path.join(PROGRAM_FILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(PROGRAM_FILES_X86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(LOCAL_APP_DATA, 'Google', 'Chrome', 'Application', 'chrome.exe')
    ]},
    { id: 'edge', name: 'Microsoft Edge', exeName: 'msedge.exe', category: 'browser', paths: [
      path.join(PROGRAM_FILES_X86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(PROGRAM_FILES, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    ]},
    { id: 'brave', name: 'Brave Browser', exeName: 'brave.exe', category: 'browser', paths: [
      path.join(PROGRAM_FILES, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(PROGRAM_FILES_X86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(LOCAL_APP_DATA, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')
    ]},
    { id: 'firefox', name: 'Mozilla Firefox', exeName: 'firefox.exe', category: 'browser', paths: [
      path.join(PROGRAM_FILES, 'Mozilla Firefox', 'firefox.exe'),
      path.join(PROGRAM_FILES_X86, 'Mozilla Firefox', 'firefox.exe')
    ]},
    { id: 'vscode', name: 'Visual Studio Code', exeName: 'Code.exe', category: 'dev', paths: [
      path.join(LOCAL_APP_DATA, 'Programs', 'Microsoft VS Code', 'Code.exe'),
      path.join(PROGRAM_FILES, 'Microsoft VS Code', 'Code.exe')
    ]},
    { id: 'cursor', name: 'Cursor', exeName: 'Cursor.exe', category: 'dev', paths: [
      path.join(LOCAL_APP_DATA, 'Programs', 'cursor', 'Cursor.exe'),
      path.join(LOCAL_APP_DATA, 'Programs', 'Cursor', 'Cursor.exe')
    ]},
    { id: 'telegram', name: 'Telegram', exeName: 'Telegram.exe', category: 'chat', paths: [
      path.join(ROAMING_APP_DATA, 'Telegram Desktop', 'Telegram.exe'),
      path.join(LOCAL_APP_DATA, 'Telegram Desktop', 'Telegram.exe'),
      path.join(PROGRAM_FILES, 'Telegram Desktop', 'Telegram.exe')
    ]},
    { id: 'discord', name: 'Discord', exeName: 'Discord.exe', category: 'chat', paths: [
      findLatestSubdirExe(path.join(LOCAL_APP_DATA, 'Discord'), 'app-', 'Discord.exe'),
      path.join(LOCAL_APP_DATA, 'Discord', 'Discord.exe')
    ].filter(Boolean)},
    { id: 'whatsapp', name: 'WhatsApp', exeName: 'WhatsApp.exe', category: 'chat', paths: [
      path.join(LOCAL_APP_DATA, 'WhatsApp', 'WhatsApp.exe')
    ]},
    { id: 'spotify', name: 'Spotify', exeName: 'Spotify.exe', category: 'media', paths: [
      path.join(ROAMING_APP_DATA, 'Spotify', 'Spotify.exe'),
      path.join(LOCAL_APP_DATA, 'Spotify', 'Spotify.exe')
    ]},
    { id: 'steam', name: 'Steam', exeName: 'steam.exe', category: 'game', paths: [
      path.join(PROGRAM_FILES_X86, 'Steam', 'steam.exe'),
      path.join(PROGRAM_FILES, 'Steam', 'steam.exe')
    ]}
  ];
}

let cachedAdmin = null;
function isAdmin() {
  if (cachedAdmin !== null) return cachedAdmin;
  if (process.platform !== 'win32') {
    cachedAdmin = false;
    return false;
  }
  try {
    execFileSync('net.exe', ['session'], { windowsHide: true, timeout: 2500, stdio: 'ignore' });
    cachedAdmin = true;
  } catch {
    cachedAdmin = false;
  }
  return cachedAdmin;
}

function runTool(exe, args, timeout = 5000) {
  return new Promise((resolve) => {
    execFile(exe, args, { windowsHide: true, timeout, maxBuffer: 12 * 1024 * 1024, encoding: 'utf8' }, (err, stdout) => {
      resolve(err ? '' : String(stdout || ''));
    });
  });
}

// Fast pure-Node .lnk target extractor (reads Windows Shell Link binary without spawning PowerShell; verified via fs.existsSync)
function extractExeFromLnk(lnkPath) {
  try {
    const buf = fs.readFileSync(lnkPath);
    if (buf.length < 76 || buf.readUInt32LE(0) !== 0x4c) return '';
    // Match UTF-16LE paths like C:\...\app.exe
    const u16 = buf.toString('utf16le');
    const m16 = /[A-Za-z]:\\[^\x00-\x1f<>:"|?*]{3,240}\.exe/ig;
    let m;
    while ((m = m16.exec(u16)) !== null) {
      const cand = m[0];
      if (!IGNORE_PATH_RE.test(cand) && fs.existsSync(cand)) return cand;
    }
    // Match ASCII/Latin1 paths
    const lat = buf.toString('latin1');
    const m8 = /[A-Za-z]:\\[^\x00-\x1f<>:"|?*]{3,240}\.exe/ig;
    while ((m = m8.exec(lat)) !== null) {
      const cand = m[0];
      if (!IGNORE_PATH_RE.test(cand) && fs.existsSync(cand)) return cand;
    }
  } catch {}
  return '';
}

function scanShortcutDirs() {
  const found = [];
  const dirs = [
    path.join(ROAMING_APP_DATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(os.homedir(), 'Desktop'),
    'C:\\Users\\Public\\Desktop'
  ];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile() && /\.lnk$/i.test(ent.name)) {
        const target = extractExeFromLnk(full);
        if (target) found.push({ n: ent.name.replace(/\.lnk$/i, ''), p: target, s: 'shortcut' });
      }
    }
  };
  for (const d of dirs) if (d && fs.existsSync(d)) walk(d, 0);
  return found;
}

function cleanExePath(raw) {
  if (!raw) return '';
  let p = String(raw).trim();
  if (p.startsWith('"')) {
    const endQ = p.indexOf('"', 1);
    if (endQ > 1) p = p.slice(1, endQ);
  }
  const comma = p.indexOf(',');
  if (comma > 0 && /\.exe$/i.test(p.slice(0, comma).trim())) p = p.slice(0, comma).trim();
  p = p.replace(/^"|"$/g, '').trim();
  if (!/^[A-Za-z]:\\.*\.exe$/i.test(p)) return '';
  if (IGNORE_PATH_RE.test(p)) return '';
  return p;
}

async function scanRegistryApps() {
  const found = [];
  const [apLm, apCu, unLm, unWow, unCu] = await Promise.all([
    runTool('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths', '/s', '/ve']),
    runTool('reg.exe', ['query', 'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths', '/s', '/ve']),
    runTool('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s']),
    runTool('reg.exe', ['query', 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s']),
    runTool('reg.exe', ['query', 'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s'])
  ]);

  // Parse App Paths
  for (const out of [apLm, apCu]) {
    let curKey = '';
    for (const line of out.split(/\r?\n/)) {
      const tr = line.trim();
      if (/^HKEY_/i.test(tr)) {
        curKey = path.basename(tr).replace(/\.exe$/i, '');
      } else if (tr.includes('REG_SZ') || tr.includes('REG_EXPAND_SZ')) {
        const idx = tr.search(/REG_(?:EXPAND_)?SZ\s+/);
        if (idx >= 0) {
          let val = tr.slice(idx).replace(/^REG_(?:EXPAND_)?SZ\s+/, '').trim();
          val = val.replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');
          const exe = cleanExePath(val);
          if (exe && fs.existsSync(exe)) found.push({ n: curKey, p: exe, s: 'apppath' });
        }
      }
    }
  }

  // Parse Uninstall entries
  for (const out of [unLm, unWow, unCu]) {
    let curName = '', curIcon = '', curLoc = '';
    const flush = () => {
      if (!curName) return;
      let exe = cleanExePath(curIcon);
      if (exe && fs.existsSync(exe)) {
        found.push({ n: curName, p: exe, s: 'registry' });
      } else if (curLoc && fs.existsSync(curLoc)) {
        try {
          const exes = fs.readdirSync(curLoc).filter(f => /\.exe$/i.test(f) && !IGNORE_EXE_RE.test(f));
          if (exes.length === 1) {
            const cand = path.join(curLoc, exes[0]);
            if (!IGNORE_PATH_RE.test(cand)) found.push({ n: curName, p: cand, s: 'registry' });
          }
        } catch {}
      }
      curName = ''; curIcon = ''; curLoc = '';
    };
    for (const line of out.split(/\r?\n/)) {
      const tr = line.trim();
      if (/^HKEY_/i.test(tr)) { flush(); continue; }
      const mName = /^DisplayName\s+REG_(?:EXPAND_)?SZ\s+(.+)$/i.exec(tr);
      if (mName) { curName = mName[1].trim(); continue; }
      const mIcon = /^DisplayIcon\s+REG_(?:EXPAND_)?SZ\s+(.+)$/i.exec(tr);
      if (mIcon) { curIcon = mIcon[1].trim(); continue; }
      const mLoc = /^InstallLocation\s+REG_(?:EXPAND_)?SZ\s+(.+)$/i.exec(tr);
      if (mLoc) { curLoc = mLoc[1].trim().replace(/^"|"$/g, ''); continue; }
    }
    flush();
  }
  return found;
}

async function scanRunningProcesses() {
  const running = new Set();
  const found = [];
  const [csv, wmicOut] = await Promise.all([
    runTool('tasklist.exe', ['/FO', 'CSV', '/NH'], 3500),
    runTool('wmic.exe', ['process', 'get', 'Name,ExecutablePath', '/FORMAT:CSV'], 4500)
  ]);
  for (const line of csv.split(/\r?\n/)) {
    const m = /^"([^"]+)"/.exec(line.trim());
    if (m) running.add(m[1].toLowerCase());
  }
  for (const line of wmicOut.split(/\r?\n/)) {
    const parts = line.trim().split(',');
    if (parts.length >= 3) {
      const exePath = cleanExePath(parts[1]);
      const name = (parts[2] || '').trim().replace(/\.exe$/i, '');
      if (parts[2]) running.add(parts[2].trim().toLowerCase());
      if (exePath && fs.existsSync(exePath)) {
        found.push({ n: name, p: exePath, s: 'running' });
      }
    }
  }
  return { running, found };
}

function scanCommonInstallRoots() {
  const found = [];
  const roots = [
    path.join(LOCAL_APP_DATA, 'Programs'),
    PROGRAM_FILES,
    PROGRAM_FILES_X86
  ];
  for (const root of roots) {
    let dirs;
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { continue; }
    for (const d of dirs) {
      const p1 = path.join(root, d.name);
      const normDir = d.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      let items;
      try { items = fs.readdirSync(p1, { withFileTypes: true }); } catch { continue; }
      const topExes = items.filter(it => it.isFile() && /\.exe$/i.test(it.name) && !IGNORE_EXE_RE.test(it.name));
      if (topExes.length === 1) {
        found.push({ n: d.name, p: path.join(p1, topExes[0].name), s: 'dir' });
      } else if (topExes.length > 1) {
        const match = topExes.find(it => {
          const b = it.name.toLowerCase().replace(/\.exe$/, '').replace(/[^a-z0-9]/g, '');
          return b.length >= 3 && (normDir.includes(b) || b.includes(normDir));
        });
        if (match) found.push({ n: d.name, p: path.join(p1, match.name), s: 'dir' });
      }
      for (const it of items) {
        if (it.isDirectory() && /^(Application|bin|app|current)$/i.test(it.name)) {
          try {
            const subExes = fs.readdirSync(path.join(p1, it.name)).filter(sub => /\.exe$/i.test(sub) && !IGNORE_EXE_RE.test(sub));
            if (subExes.length === 1) {
              found.push({ n: d.name, p: path.join(p1, it.name, subExes[0]), s: 'dir' });
            } else {
              const sm = subExes.find(sub => {
                const b = sub.toLowerCase().replace(/\.exe$/, '').replace(/[^a-z0-9]/g, '');
                return b.length >= 3 && (normDir.includes(b) || b.includes(normDir));
              });
              if (sm) found.push({ n: d.name, p: path.join(p1, it.name, sm), s: 'dir' });
            }
          } catch {}
        }
      }
    }
  }
  return found;
}

async function discoverWindowsApps() {
  if (process.platform !== 'win32') return { apps: [], running: new Set() };
  const [regApps, runInfo] = await Promise.all([
    scanRegistryApps(),
    scanRunningProcesses()
  ]);
  const shortcutApps = scanShortcutDirs();
  const dirApps = scanCommonInstallRoots();
  // Priority order: Start Menu / Desktop shortcuts -> Registry -> Running -> Program Files scan
  return {
    apps: [...shortcutApps, ...regApps, ...runInfo.found, ...dirApps],
    running: runInfo.running
  };
}

function populateIconsBatch(appList, onDone) {
  if (process.platform !== 'win32' || !appList.length) {
    if (onDone) onDone(false);
    return Promise.resolve(false);
  }
  // Apply already-cached icons synchronously
  const missing = [];
  for (const a of appList) {
    if (!a.exePath) continue;
    const key = a.exePath.toLowerCase();
    if (iconCache.has(key)) a.icon = iconCache.get(key);
    else missing.push(a.exePath);
  }
  if (!missing.length) {
    if (onDone) onDone(false);
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const tmpIn = path.join(os.tmpdir(), `deraa-icons-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);
    try { fs.writeFileSync(tmpIn, JSON.stringify(missing), 'utf8'); } catch { if (onDone) onDone(false); return resolve(false); }
    const ps = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Drawing
$paths = Get-Content -LiteralPath $env:DERAA_ICONS_FILE -Raw -Encoding UTF8 | ConvertFrom-Json
$res = @{}
foreach ($p in $paths) {
  try {
    if ($p -and (Test-Path -LiteralPath $p -PathType Leaf)) {
      $ic = [System.Drawing.Icon]::ExtractAssociatedIcon($p)
      if ($ic) {
        $bmp = $ic.ToBitmap()
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $res[$p.ToLowerInvariant()] = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray())
        $ms.Dispose(); $bmp.Dispose(); $ic.Dispose()
      }
    }
  } catch {}
}
$res | ConvertTo-Json -Compress
`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], {
      windowsHide: true,
      timeout: 12000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, DERAA_ICONS_FILE: tmpIn }
    }, (err, stdout) => {
      try { if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn); } catch {}
      let updated = false;
      if (!err && stdout) {
        try {
          const map = JSON.parse(String(stdout).trim() || '{}');
          for (const p of missing) {
            const k = p.toLowerCase();
            iconCache.set(k, typeof map[k] === 'string' ? map[k] : '');
          }
          for (const a of appList) {
            if (!a.exePath) continue;
            const val = iconCache.get(a.exePath.toLowerCase());
            if (val && a.icon !== val) { a.icon = val; updated = true; }
          }
        } catch {}
      }
      if (onDone) onDone(updated);
      resolve(updated);
    });
  });
}

async function scanApps(customApps = [], selectedIds = [], onIconsReady = null) {
  // 100% dynamic real-time discovery from the user's actual Windows system — zero static/hardcoded entries!
  const { apps: discovered, running: runningSet } = await discoverWindowsApps();
  const selectedSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  const results = [];
  const seenExes = new Set();

  // 1) Merge user-added custom apps first
  for (const c of Array.isArray(customApps) ? customApps : []) {
    if (!c || !c.exePath) continue;
    const exeName = path.basename(c.exePath);
    const exeLower = exeName.toLowerCase();
    if (seenExes.has(exeLower)) continue;
    seenExes.add(exeLower);
    results.push({
      id: String(c.id || ('custom_' + crypto.createHash('sha1').update(c.exePath.toLowerCase()).digest('hex').slice(0, 8))),
      name: cleanDisplayName(c.name, exeName),
      exeName,
      exePath: String(c.exePath),
      running: runningSet.has(exeLower),
      category: String(c.category || categorizeApp(c.name, exeName)),
      selected: selectedSet.has(c.id),
      custom: true,
      icon: ''
    });
  }

  // 2) Merge ALL dynamically discovered Windows apps (Start Menu + Desktop + Registry App Paths + Uninstall + Running Processes + Program Files)
  for (const d of discovered) {
    if (!d || !d.p) continue;
    const exePath = String(d.p);
    const exeName = path.basename(exePath);
    const exeLower = exeName.toLowerCase();
    if (seenExes.has(exeLower)) continue;
    if (IGNORE_EXE_RE.test(exeName)) continue;
    if (IGNORE_PATH_RE.test(exePath)) continue;
    const displayName = cleanDisplayName(d.n, exeName);
    if (IGNORE_NAME_RE.test(displayName)) continue;

    seenExes.add(exeLower);
    const id = makeAppId(exeName);
    results.push({
      id,
      name: displayName,
      exeName,
      exePath,
      running: runningSet.has(exeLower),
      category: categorizeApp(displayName, exeName),
      selected: selectedSet.has(id),
      custom: false,
      icon: ''
    });
  }

  // Sort: Selected -> Browsers/Running -> Category priority -> Alphabetical
  const catRank = { browser: 0, dev: 1, chat: 2, media: 3, game: 4, other: 5 };
  results.sort((a, b) => {
    if (a.selected !== b.selected) return a.selected ? -1 : 1;
    if (a.running !== b.running) return a.running ? -1 : 1;
    const ra = catRank[a.category] ?? 9, rb = catRank[b.category] ?? 9;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, 'en');
  });

  // Apply cached icons immediately and extract any uncached native Windows .exe icons in background
  if (typeof onIconsReady === 'function') {
    for (const a of results) {
      if (a.exePath && iconCache.has(a.exePath.toLowerCase())) a.icon = iconCache.get(a.exePath.toLowerCase());
    }
    populateIconsBatch(results, onIconsReady).catch(() => {});
  } else {
    await populateIconsBatch(results);
  }

  return results;
}

function createCustomAppEntry(exePath) {
  const clean = String(exePath || '').trim();
  if (!clean || !/\.exe$/i.test(clean) || !fs.existsSync(clean)) {
    throw new Error('ملف التطبيق (.exe) غير صالح أو غير موجود.');
  }
  const exeName = path.basename(clean);
  const baseName = cleanDisplayName('', exeName);
  const id = 'custom_' + crypto.createHash('sha1').update(clean.toLowerCase()).digest('hex').slice(0, 8);
  return {
    id,
    name: baseName,
    exeName,
    exePath: clean,
    category: categorizeApp(baseName, exeName),
    custom: true
  };
}

async function launchIsolatedApp(appEntry, httpPort, socksPort, dataDir) {
  if (!appEntry || !appEntry.exePath || !fs.existsSync(appEntry.exePath)) {
    throw new Error('مسار البرنامج غير موجود على الجهاز. أضفه يدوياً أو حدّث قائمة البرامج.');
  }
  const exePath = appEntry.exePath;
  const exeLower = path.basename(exePath).toLowerCase();
  const httpUrl = `http://127.0.0.1:${Number(httpPort)}`;
  const socksUrl = `socks5://127.0.0.1:${Number(socksPort)}`;

  const env = {
    ...process.env,
    HTTP_PROXY: httpUrl,
    HTTPS_PROXY: httpUrl,
    ALL_PROXY: socksUrl,
    http_proxy: httpUrl,
    https_proxy: httpUrl,
    all_proxy: socksUrl,
    NO_PROXY: 'localhost,127.0.0.1,::1',
    no_proxy: 'localhost,127.0.0.1,::1'
  };
  delete env.ELECTRON_RUN_AS_NODE;

  const args = [];
  if (CHROMIUM_EXES.has(exeLower)) {
    args.push(`--proxy-server=${httpUrl}`);
    args.push('--proxy-bypass-list=localhost;127.0.0.1');
    const { running } = await discoverWindowsApps();
    if (running.has(exeLower) && dataDir) {
      const isolatedProfile = path.join(dataDir, 'browser-profiles', appEntry.id || exeLower.replace(/\.exe$/i, ''));
      try { fs.mkdirSync(isolatedProfile, { recursive: true }); } catch {}
      args.push(`--user-data-dir=${isolatedProfile}`);
    }
  } else if (ELECTRON_EXES.has(exeLower)) {
    args.push(`--proxy-server=${httpUrl}`);
    args.push('--proxy-bypass-list=localhost;127.0.0.1');
  }

  const child = spawn(exePath, args, {
    cwd: path.dirname(exePath),
    env,
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  });
  child.unref();

  return {
    appId: appEntry.id,
    name: appEntry.name,
    exeName: appEntry.exeName || path.basename(exePath),
    pid: child.pid || 0,
    launchedAt: Date.now()
  };
}

function relaunchElevated(appPath) {
  if (process.platform !== 'win32') return false;
  const exe = process.execPath;
  const isPackagedExe = !/electron\.exe$/i.test(path.basename(exe));
  const cwd = isPackagedExe ? path.dirname(exe) : process.cwd();
  const env = {
    ...process.env,
    DERAA_EXE: exe,
    DERAA_ARG: appPath || '.',
    DERAA_CWD: cwd
  };
  const ps = isPackagedExe
    ? 'Start-Process -FilePath $env:DERAA_EXE -WorkingDirectory $env:DERAA_CWD -Verb RunAs'
    : 'Start-Process -FilePath $env:DERAA_EXE -ArgumentList $env:DERAA_ARG -WorkingDirectory $env:DERAA_CWD -Verb RunAs';
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], {
    env,
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  });
  child.unref();
  return true;
}

module.exports = {
  isAdmin,
  scanApps,
  createCustomAppEntry,
  launchIsolatedApp,
  relaunchElevated
};
