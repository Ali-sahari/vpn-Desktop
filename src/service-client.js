'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn, execFileSync } = require('child_process');

const SERVICE_NAME = 'DeraaVpnService';
const PIPE_PATH = '\\\\.\\pipe\\DeraaVpnServicePipe';
const DATA_DIR = 'C:\\ProgramData\\DeraaVPN';
const TOKEN_FILE = path.join(DATA_DIR, 'service-token.txt');

function getServiceBinPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', 'deraa-vpn-service.exe'),
    path.join(path.dirname(process.execPath || ''), 'resources', 'bin', 'deraa-vpn-service.exe'),
    path.join(__dirname, '..', 'resources', 'bin', 'deraa-vpn-service.exe'),
    path.join(__dirname, '..', 'bin', 'deraa-vpn-service.exe')
  ];
  for (const p of candidates) {
    if (p && !p.includes('.asar') && fs.existsSync(p)) return p;
  }
  return '';
}

function readAuthToken() {
  try {
    if (fs.existsSync(TOKEN_FILE)) return fs.readFileSync(TOKEN_FILE, 'ascii').trim();
  } catch {}
  return '';
}

function sendPipeCommandOnce(payload, token, timeoutMs = 6000) {
  return new Promise((resolve) => {
    let settled = false;
    let buf = '';
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { sock.destroy(); } catch {}
      resolve(res);
    };

    const sock = net.connect(PIPE_PATH);
    const timer = setTimeout(() => finish({ ok: false, error: 'service_timeout' }), timeoutMs);

    sock.once('connect', () => {
      const msg = JSON.stringify({ ...payload, token }) + '\n';
      sock.write(msg, 'utf8');
    });
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const nl = buf.indexOf('\n');
      if (nl >= 0) {
        try {
          finish(JSON.parse(buf.slice(0, nl).trim()));
        } catch {
          finish({ ok: false, error: 'invalid_response' });
        }
      }
    });
    sock.once('error', (err) => finish({ ok: false, error: 'service_unreachable', code: err && err.code }));
    sock.once('close', () => {
      if (!settled) {
        try {
          if (buf.trim()) return finish(JSON.parse(buf.trim()));
        } catch {}
        finish({ ok: false, error: 'connection_closed' });
      }
    });
  });
}

async function sendPipeCommand(payload, timeoutMs = 6000) {
  if (process.platform !== 'win32') return { ok: false, error: 'windows_only' };
  const token = readAuthToken();
  if (!token) return { ok: false, error: 'no_token' };

  const first = await sendPipeCommandOnce(payload, token, timeoutMs);
  if (first.ok) return first;
  if (first.error === 'service_unreachable' || first.error === 'connection_closed') {
    await new Promise(r => setTimeout(r, 90));
    return await sendPipeCommandOnce(payload, token, timeoutMs);
  }
  return first;
}

async function pingService() {
  const res = await sendPipeCommand({ cmd: 'ping' }, 1500);
  if (res && res.ok) {
    return {
      available: true,
      running: !!res.running,
      pid: Number(res.pid) || 0,
      rxBytes: Number(res.rxBytes) || 0,
      txBytes: Number(res.txBytes) || 0,
      version: String(res.version || '')
    };
  }
  return { available: false, running: false, pid: 0, rxBytes: 0, txBytes: 0, version: '' };
}

async function startServiceTunnel(configObj, clientPid = process.pid) {
  const configB64 = Buffer.from(JSON.stringify(configObj), 'utf8').toString('base64');
  return await sendPipeCommand({ cmd: 'start', configB64, clientPid: Number(clientPid) || 0 }, 9000);
}

async function stopServiceTunnel() {
  return await sendPipeCommand({ cmd: 'stop' }, 5000);
}

function runElevatedPs(script, envVars = {}) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(String(script || ''), 'utf16le').toString('base64');

    // Check if already admin -> run directly without UAC; otherwise trigger single standard UAC prompt
    let alreadyAdmin = false;
    try { execFileSync('net.exe', ['session'], { windowsHide: true, timeout: 2000, stdio: 'ignore' }); alreadyAdmin = true; } catch {}

    if (alreadyAdmin) {
      const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], {
        windowsHide: true,
        stdio: 'ignore',
        env: { ...process.env, ...envVars }
      });
      p.once('exit', (code) => resolve({ ok: code === 0, code }));
      p.once('error', (err) => resolve({ ok: false, error: err.message }));
    } else {
      const launcher = `$p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-NonInteractive','-WindowStyle','Hidden','-EncodedCommand','${encoded}') -Verb RunAs -PassThru -Wait; exit $p.ExitCode`;
      const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', launcher], {
        windowsHide: true,
        stdio: 'ignore',
        env: { ...process.env, ...envVars }
      });
      p.once('exit', (code) => resolve({ ok: code === 0, code }));
      p.once('error', (err) => resolve({ ok: false, error: err.message }));
    }
  });
}

async function installService() {
  const binPath = getServiceBinPath();
  if (!binPath) throw new Error('ملف الخدمة deraa-vpn-service.exe غير موجود.');

  const safeBin = binPath.replace(/'/g, "''");
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Stop-Service -Name '${SERVICE_NAME}' -Force -ErrorAction SilentlyContinue
sc.exe stop ${SERVICE_NAME} | Out-Null
Start-Sleep -Milliseconds 600
sc.exe delete ${SERVICE_NAME} | Out-Null
Start-Sleep -Milliseconds 600
$bin = '${safeBin}'
try {
  New-Service -Name '${SERVICE_NAME}' -BinaryPathName ('"' + $bin + '"') -DisplayName 'Deraa VPN Service' -StartupType Automatic -Description 'Local WireGuard/V2Ray TUN Split-Tunneling service for Deraa VPN PRO.' -ErrorAction Stop | Out-Null
} catch {
  exit 2
}
sc.exe failure ${SERVICE_NAME} reset= 86400 actions= restart/3000/restart/5000//0 | Out-Null
try {
  Start-Service -Name '${SERVICE_NAME}' -ErrorAction Stop
} catch {
  exit 3
}
exit 0
`;
  const r = await runElevatedPs(script);
  if (!r.ok) throw new Error('تم إلغاء تثبيت الخدمة أو فشل الحصول على موافقة المسؤول.');

  for (let i = 0; i < 20; i++) {
    const st = await pingService();
    if (st.available) return { ok: true, service: st };
    await new Promise(res => setTimeout(res, 250));
  }
  throw new Error('تم تثبيت الخدمة لكنها لم تستجب بعد.');
}

async function uninstallService() {
  await stopServiceTunnel().catch(() => {});
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
sc.exe stop ${SERVICE_NAME} | Out-Null
Start-Sleep -Milliseconds 600
sc.exe delete ${SERVICE_NAME} | Out-Null
Remove-Item -LiteralPath '${DATA_DIR}' -Recurse -Force -ErrorAction SilentlyContinue
exit 0
`;
  const r = await runElevatedPs(script);
  if (!r.ok) throw new Error('تم إلغاء إزالة الخدمة.');
  return { ok: true };
}

module.exports = {
  SERVICE_NAME,
  getServiceBinPath,
  pingService,
  startServiceTunnel,
  stopServiceTunnel,
  installService,
  uninstallService
};
