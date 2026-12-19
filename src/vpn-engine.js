'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const http = require('http');
const tls = require('tls');
const crypto = require('crypto');
const zlib = require('zlib');
const EventEmitter = require('events');
const { spawn, execFile, execFileSync } = require('child_process');
const { app, safeStorage, net: electronNet } = require('electron');

const {
  COUNTRIES,
  HOST_SAFE_RE,
  cleanText,
  getCountryAr,
  parseEndpointHostPort,
  sanitizeWg,
  parseWireGuardConf,
  parseProxyUriList,
  buildWireproxyConf,
  buildSingBoxConfig
} = require('./uri-parser');

const {
  isAdmin,
  scanApps,
  createCustomAppEntry,
  launchIsolatedApp
} = require('./split-tunnel');

const {
  pingService,
  startServiceTunnel,
  stopServiceTunnel,
  installService,
  uninstallService
} = require('./service-client');

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const WIN_REG = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const WIN_REFRESH_PS = `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class INet{[DllImport("wininet.dll",SetLastError=true)]public static extern bool InternetSetOption(IntPtr h,int o,IntPtr b,int l);}';[INet]::InternetSetOption([IntPtr]::Zero,39,[IntPtr]::Zero,0)|Out-Null;[INet]::InternetSetOption([IntPtr]::Zero,37,[IntPtr]::Zero,0)|Out-Null`;

const DEFAULT_SETTINGS = {
  autoFailover: true,
  autoSwitchStrongest: true,
  dohEnabled: true,
  lowMtu: true,
  tunMode: true,
  minimizeToTray: true,
  theme: 'dark'
};

function wipeFile(fp) {
  try {
    if (fp && fs.existsSync(fp)) {
      const len = Math.max(64, fs.statSync(fp).size || 512);
      fs.writeFileSync(fp, Buffer.alloc(len, 0));
      fs.unlinkSync(fp);
    }
  } catch {}
}

function getBinPath(exeName) {
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', exeName),
    path.join(path.dirname(process.execPath || ''), 'resources', 'bin', exeName),
    path.join(__dirname, '..', 'bin', exeName),
    path.join(process.cwd(), 'bin', exeName)
  ];
  for (const p of candidates) {
    if (p && !p.includes('.asar') && fs.existsSync(p)) return p;
  }
  return '';
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

function waitPort(port, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const sock = net.connect({ host: '127.0.0.1', port });
      sock.once('connect', () => { sock.destroy(); resolve(true); });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() - start >= timeoutMs) reject(new Error('انتهت مهلة تشغيل النفق المحلي.'));
        else setTimeout(attempt, 120);
      });
    };
    attempt();
  });
}

function runReg(args) {
  if (process.platform !== 'win32') return '';
  try {
    return execFileSync('reg.exe', args, { windowsHide: true, timeout: 4000, encoding: 'utf8' });
  } catch { return ''; }
}

function notifyWinInet() {
  if (process.platform !== 'win32') return;
  try {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', WIN_REFRESH_PS], {
      windowsHide: true,
      stdio: 'ignore',
      detached: true
    });
    p.unref();
  } catch {}
}

function readWinProxy() {
  if (process.platform !== 'win32') return { enable: 0, server: '' };
  const out = runReg(['query', WIN_REG]);
  const enM = /ProxyEnable\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(out);
  const srvM = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(out);
  return { enable: enM ? parseInt(enM[1], 16) : 0, server: srvM ? srvM[1].trim() : '' };
}

function applyWinProxy(enable, httpPort, prevServer = '') {
  if (process.platform !== 'win32') return false;
  if (enable) {
    runReg(['add', WIN_REG, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', '1', '/f']);
    runReg(['add', WIN_REG, '/v', 'ProxyServer', '/t', 'REG_SZ', '/d', `127.0.0.1:${Number(httpPort)}`, '/f']);
    runReg(['add', WIN_REG, '/v', 'ProxyOverride', '/t', 'REG_SZ', '/d', '<local>;localhost;127.0.0.1', '/f']);
  } else {
    runReg(['add', WIN_REG, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', '0', '/f']);
    if (prevServer) runReg(['add', WIN_REG, '/v', 'ProxyServer', '/t', 'REG_SZ', '/d', String(prevServer), '/f']);
    else runReg(['delete', WIN_REG, '/v', 'ProxyServer', '/f']);
  }
  notifyWinInet();
  return true;
}

function computeQuality(ok, ms) {
  if (!ok) return { quality: 0, status: 'offline' };
  const lat = Math.max(0, Number(ms) || 0);
  let quality;
  if (lat <= 120) quality = Math.round(100 - (lat / 120) * 5);
  else if (lat <= 250) quality = Math.round(94 - ((lat - 121) / 129) * 14);
  else if (lat <= 500) quality = Math.round(79 - ((lat - 251) / 249) * 19);
  else if (lat <= 1200) quality = Math.round(59 - ((lat - 501) / 699) * 24);
  else quality = Math.max(20, Math.round(34 - Math.min(1, (lat - 1200) / 3000) * 14));
  quality = Math.max(0, Math.min(100, quality));
  const status = quality >= 60 ? 'online' : 'slow';
  return { quality, status };
}

function sanitizeLastProbe(p) {
  if (!p || typeof p !== 'object') return null;
  const ok = !!p.ok;
  const ms = Math.max(0, Math.round(Number(p.ms) || 0));
  const computed = computeQuality(ok, ms);
  const quality = typeof p.quality === 'number' && p.quality >= 0 && p.quality <= 100 ? Math.round(p.quality) : computed.quality;
  const status = ['online', 'slow', 'offline'].includes(p.status) ? p.status : computed.status;
  return {
    ok,
    quality,
    ms,
    ip: cleanText(p.ip || '', 64),
    loc: cleanText(p.loc || '', 16),
    colo: cleanText(p.colo || '', 16),
    status,
    method: p.method === 'tunnel' ? 'tunnel' : 'ping',
    checkedAt: Number(p.checkedAt) || Date.now(),
    ...(p.error ? { error: cleanText(p.error, 128) } : {})
  };
}

function tcpRttProbe(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let done = false;
    const finish = (ok, err = '') => {
      if (done) return;
      done = true;
      resolve({ ok, ms: Math.max(1, Date.now() - t0), error: err });
    };
    const sock = net.connect({ host, port });
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => {
      const ms = Math.max(1, Date.now() - t0);
      sock.destroy();
      // Reject physically impossible <12ms local TUN echo for remote endpoints
      if (ms < 12 && !/^(127\.|10\.|192\.168\.)/.test(host)) finish(false, 'رد محلي وهمي.');
      else finish(true);
    });
    sock.once('error', (e) => {
      const ms = Math.max(1, Date.now() - t0);
      sock.destroy();
      if (e && e.code === 'ECONNREFUSED' && ms >= 12) finish(true);
      else finish(false, 'الخادم لا يستجيب.');
    });
    sock.once('timeout', () => { sock.destroy(); finish(false, 'انتهت مهلة الفحص.'); });
  });
}

function probeEndpoint(endpoint, fallbackLoc = '') {
  return new Promise((resolve) => {
    const { host, port } = parseEndpointHostPort(endpoint);
    if (!host || !HOST_SAFE_RE.test(host)) {
      return resolve({ ok: false, ms: 0, ip: '', loc: '', colo: '', method: 'ping', error: 'عنوان خادم غير صالح.' });
    }
    const t0 = Date.now();
    const fallbackTcp = async () => {
      const p1 = port && port !== 51820 ? port : 443;
      const r = await tcpRttProbe(host, p1, 2000);
      if (r.ok) return resolve({ ok: true, ms: r.ms, ip: '', loc: fallbackLoc, colo: '', method: 'ping' });
      if (p1 !== 443) {
        const r2 = await tcpRttProbe(host, 443, 1600);
        if (r2.ok) return resolve({ ok: true, ms: r2.ms, ip: '', loc: fallbackLoc, colo: '', method: 'ping' });
      }
      resolve({ ok: false, ms: r.ms, ip: '', loc: '', colo: '', method: 'ping', error: r.error || 'الخادم لا يستجيب.' });
    };
    if (process.platform === 'win32') {
      execFile('ping.exe', ['-n', '1', '-w', '1800', host], { windowsHide: true, timeout: 2800, encoding: 'utf8' }, (err, stdout) => {
        const out = String(stdout || '');
        const m = /(?:time|الوقت)\s*[=<]\s*(\d+)/i.exec(out) || /[=<]\s*(\d+)\s*(?:ms|مللي)/i.exec(out);
        if (!err && (m || /TTL=/i.test(out))) {
          const ms = m ? Math.max(1, Number(m[1])) : Math.max(1, Date.now() - t0);
          // Ignore fake <12ms local TUN/adapter echo when VPN is active
          if (ms >= 12) {
            return resolve({ ok: true, ms, ip: '', loc: fallbackLoc, colo: '', method: 'ping' });
          }
        }
        fallbackTcp();
      });
    } else {
      fallbackTcp();
    }
  });
}

// Fast end-to-end encrypted tunnel check (~250-500ms): verifies WireGuard/V2Ray handshake + real remote TCP SYN-ACK
function fastVerifyTunnel(httpPort, timeoutMs = 2600) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let done = false;
    const finish = (ok, error = '') => {
      if (done) return;
      done = true;
      resolve({ ok, ms: Math.max(1, Date.now() - t0), error });
    };
    if (!httpPort) return finish(false, 'لا يوجد نفق نشط.');
    const req = http.request({
      host: '127.0.0.1',
      port: Number(httpPort),
      method: 'CONNECT',
      path: '1.1.1.1:443',
      headers: { Host: '1.1.1.1:443' },
      timeout: timeoutMs
    });
    req.on('connect', (res, sock) => {
      try { sock.destroy(); } catch {}
      if (res.statusCode === 200) finish(true);
      else finish(false, `فشل النفق (${res.statusCode})`);
    });
    req.on('timeout', () => { req.destroy(); finish(false, 'انتهت مهلة التحقق.'); });
    req.on('error', () => finish(false, 'النفق غير متصل.'));
    req.end();
  });
}

function checkDirectTrace() {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let done = false;
    const finish = (res) => {
      if (done) return;
      done = true;
      resolve({ ...res, ms: Math.max(1, Date.now() - t0) });
    };
    const tlsSock = tls.connect({ host: '1.1.1.1', port: 443, servername: 'cloudflare.com' }, () => {
      tlsSock.write('GET /cdn-cgi/trace HTTP/1.1\r\nHost: cloudflare.com\r\nConnection: close\r\n\r\n');
    });
    let buf = '';
    tlsSock.setTimeout(7000);
    tlsSock.on('data', d => { buf += d.toString('utf8'); });
    tlsSock.on('end', () => {
      const ip = (/^ip=(.+)$/m.exec(buf) || [])[1] || '';
      const loc = (/^loc=(.+)$/m.exec(buf) || [])[1] || '';
      const colo = (/^colo=(.+)$/m.exec(buf) || [])[1] || '';
      finish({ ok: !!ip, ip: ip.trim(), loc: loc.trim(), colo: colo.trim() });
    });
    tlsSock.on('timeout', () => { tlsSock.destroy(); finish({ ok: false, ip: '', loc: '', colo: '', error: 'انتهت مهلة الفحص المباشر.' }); });
    tlsSock.on('error', () => {
      // Fallback to electronNet if direct IP TLS blocked
      electronNet.fetch('https://cloudflare.com/cdn-cgi/trace').then(r => r.text()).then(txt => {
        const ip = (/^ip=(.+)$/m.exec(txt) || [])[1] || '';
        const loc = (/^loc=(.+)$/m.exec(txt) || [])[1] || '';
        const colo = (/^colo=(.+)$/m.exec(txt) || [])[1] || '';
        finish({ ok: !!ip, ip: ip.trim(), loc: loc.trim(), colo: colo.trim() });
      }).catch(() => finish({ ok: false, ip: '', loc: '', colo: '', error: 'تعذّر الاتصال المباشر.' }));
    });
  });
}

function hasLocalNetworkInterface() {
  try {
    const ifaces = os.networkInterfaces();
    for (const [name, list] of Object.entries(ifaces || {})) {
      if (/^(DeraaVPN|VPN\s*PRO|wintun|sing-box|wireguard|tun\d*|tap\d*)/i.test(name)) continue;
      for (const info of list || []) {
        if (!info || info.internal || !info.address) continue;
        if (info.family === 'IPv4' || info.family === 4) {
          if (info.address.startsWith('169.254.') || info.address.startsWith('127.')) continue;
          return true;
        }
        if (info.family === 'IPv6' || info.family === 6) {
          const low = info.address.toLowerCase();
          if (low === '::1' || low.startsWith('fe80:')) continue;
          return true;
        }
      }
    }
  } catch {}
  return false;
}

function checkInternetAvailable(timeoutMs = 2800) {
  if (!hasLocalNetworkInterface()) return Promise.resolve(false);
  const targets = [
    { host: '1.1.1.1', port: 443 },
    { host: '8.8.8.8', port: 443 },
    { host: '9.9.9.9', port: 443 },
    { host: '1.0.0.1', port: 443 }
  ];
  return new Promise((resolve) => {
    let settled = false;
    let remaining = targets.length;
    const sockets = [];
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      for (const s of sockets) {
        try { s.destroy(); } catch {}
      }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    if (timer.unref) timer.unref();

    for (const t of targets) {
      const sock = net.connect({ host: t.host, port: t.port });
      sockets.push(sock);
      sock.setTimeout(timeoutMs);
      sock.once('connect', () => {
        clearTimeout(timer);
        finish(true);
      });
      const onFail = () => {
        try { sock.destroy(); } catch {}
        remaining--;
        if (remaining <= 0) {
          clearTimeout(timer);
          finish(false);
        }
      };
      sock.once('error', onFail);
      sock.once('timeout', onFail);
    }
  });
}

function checkViaHttpProxyOnce(httpPort, connectHost = '1.1.1.1', timeoutMs = 6000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let done = false;
    const finish = (res) => {
      if (done) return;
      done = true;
      resolve({ ...res, ms: Math.max(1, Date.now() - t0) });
    };
    if (!httpPort) return finish({ ok: false, ip: '', loc: '', colo: '', error: 'لا يوجد نفق نشط.' });

    const req = http.request({
      host: '127.0.0.1',
      port: Number(httpPort),
      method: 'CONNECT',
      path: `${connectHost}:443`,
      headers: { Host: `${connectHost}:443` },
      timeout: timeoutMs
    });
    req.on('connect', (res, sock) => {
      if (res.statusCode !== 200) {
        sock.destroy();
        return finish({ ok: false, ip: '', loc: '', colo: '', error: `فشل النفق (${res.statusCode})` });
      }
      const tlsSock = tls.connect({ socket: sock, servername: 'cloudflare.com' }, () => {
        tlsSock.write('GET /cdn-cgi/trace HTTP/1.1\r\nHost: cloudflare.com\r\nConnection: close\r\n\r\n');
      });
      let buf = '';
      tlsSock.setTimeout(timeoutMs);
      tlsSock.on('data', d => { buf += d.toString('utf8'); });
      tlsSock.on('end', () => {
        const ip = (/^ip=(.+)$/m.exec(buf) || [])[1] || '';
        const loc = (/^loc=(.+)$/m.exec(buf) || [])[1] || '';
        const colo = (/^colo=(.+)$/m.exec(buf) || [])[1] || '';
        finish({ ok: !!ip, ip: ip.trim(), loc: loc.trim(), colo: colo.trim() });
      });
      tlsSock.on('timeout', () => { tlsSock.destroy(); finish({ ok: false, ip: '', loc: '', colo: '', error: 'انتهت مهلة الفحص عبر النفق.' }); });
      tlsSock.on('error', () => finish({ ok: false, ip: '', loc: '', colo: '', error: 'تعذّر الاتصال عبر النفق.' }));
    });
    req.on('timeout', () => { req.destroy(); finish({ ok: false, ip: '', loc: '', colo: '', error: 'انتهت مهلة النفق.' }); });
    req.on('error', () => finish({ ok: false, ip: '', loc: '', colo: '', error: 'النفق غير متصل.' }));
    req.end();
  });
}

async function checkViaHttpProxy(httpPort, timeoutMs = 6000) {
  const first = await checkViaHttpProxyOnce(httpPort, '1.1.1.1', timeoutMs);
  if (first.ok) return first;
  return await checkViaHttpProxyOnce(httpPort, 'cloudflare.com', Math.min(timeoutMs, 5000));
}

async function registerCloudflareWarp() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const pubRaw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
  const privRaw = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32).toString('base64');
  const tos = new Date().toISOString().replace(/\.\d{3}Z$/, '.000+00:00');
  const res = await electronNet.fetch('https://api.cloudflareclient.com/v0a2158/reg', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'User-Agent': 'okhttp/3.12.1',
      'CF-Client-Version': 'a-6.10-2158'
    },
    body: JSON.stringify({ key: pubRaw, install_id: '', fcm_token: '', tos, model: 'PC', serial_number: '', locale: 'en_US' })
  });
  if (!res.ok) throw new Error('فشل تسجيل Cloudflare WARP (رد الخادم: ' + res.status + ')');
  const data = await res.json();
  const cfg = data && data.config;
  const peer = cfg && cfg.peers && cfg.peers[0];
  const v4 = cfg && cfg.interface && cfg.interface.addresses && cfg.interface.addresses.v4;
  if (!peer || !peer.public_key || !v4) throw new Error('بيانات Cloudflare WARP غير مكتملة.');
  const host = (peer.endpoint && (peer.endpoint.v4 || peer.endpoint.host)) || 'engage.cloudflareclient.com:2408';
  const endpoint = host.includes(':') ? host.replace(/:0$/, ':2408') : `${host}:2408`;
  const wg = sanitizeWg({
    privateKey: privRaw,
    address: `${v4}/32`,
    dns: '1.1.1.1',
    mtu: 1280,
    publicKey: peer.public_key,
    presharedKey: '',
    endpoint,
    keepalive: 25
  });
  return {
    id: crypto.randomBytes(6).toString('hex'),
    name: 'Cloudflare WARP (مجاني)',
    code: 'WARP',
    countryAr: getCountryAr('WARP'),
    protocol: 'wireguard',
    kind: 'warp',
    endpoint: wg.endpoint,
    favorite: false,
    createdAt: Date.now(),
    wg
  };
}

function isInTimeWindow(startTime, endTime, now = new Date()) {
  const sm = TIME_RE.exec(String(startTime || ''));
  const em = TIME_RE.exec(String(endTime || ''));
  if (!sm || !em) return false;
  const sMin = Number(sm[1]) * 60 + Number(sm[2]);
  const eMin = Number(em[1]) * 60 + Number(em[2]);
  if (sMin === eMin) return false;
  const curMin = now.getHours() * 60 + now.getMinutes();
  if (sMin < eMin) return curMin >= sMin && curMin < eMin;
  return curMin >= sMin || curMin < eMin;
}

// Local 127.0.0.1 TCP metering relay for exact zero-overhead byte telemetry
function createMeterRelay(listenPort, targetPort, onTx, onRx) {
  return new Promise((resolve, reject) => {
    const sockets = new Set();
    const server = net.createServer((clientSock) => {
      const upstream = net.connect({ host: '127.0.0.1', port: targetPort });
      sockets.add(clientSock);
      sockets.add(upstream);

      clientSock.on('data', (chunk) => {
        onTx(chunk.length);
        if (!upstream.destroyed) upstream.write(chunk);
      });
      upstream.on('data', (chunk) => {
        onRx(chunk.length);
        if (!clientSock.destroyed) clientSock.write(chunk);
      });

      const cleanup = () => {
        sockets.delete(clientSock);
        sockets.delete(upstream);
        if (!clientSock.destroyed) clientSock.destroy();
        if (!upstream.destroyed) upstream.destroy();
      };
      clientSock.on('error', cleanup);
      upstream.on('error', cleanup);
      clientSock.on('close', cleanup);
      upstream.on('close', cleanup);
    });

    server.on('error', reject);
    server.listen(listenPort, '127.0.0.1', () => {
      resolve({
        server,
        close: () => {
          for (const s of sockets) { try { s.destroy(); } catch {} }
          sockets.clear();
          try { server.close(); } catch {}
        }
      });
    });
  });
}

function extractConfsFromZip(buf) {
  const results = [];
  if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.length > 15 * 1024 * 1024) return results;
  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocd = -1;
  const minOff = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return results;
  const totalEntries = Math.min(buf.readUInt16LE(eocd + 10), 250);
  let cdOff = buf.readUInt32LE(eocd + 16);

  for (let idx = 0; idx < totalEntries && results.length < 150; idx++) {
    if (cdOff + 46 > buf.length || buf.readUInt32LE(cdOff) !== 0x02014b50) break;
    const method = buf.readUInt16LE(cdOff + 10);
    const compSize = buf.readUInt32LE(cdOff + 20);
    const uncompSize = buf.readUInt32LE(cdOff + 24);
    const nameLen = buf.readUInt16LE(cdOff + 28);
    const extraLen = buf.readUInt16LE(cdOff + 30);
    const commentLen = buf.readUInt16LE(cdOff + 32);
    const localOff = buf.readUInt32LE(cdOff + 42);
    const entryName = buf.slice(cdOff + 46, cdOff + 46 + nameLen).toString('utf8');
    cdOff += 46 + nameLen + extraLen + commentLen;

    if (!entryName || entryName.endsWith('/') || entryName.includes('__MACOSX/')) continue;
    if (!/\.conf$/i.test(entryName)) continue;
    if (uncompSize <= 0 || uncompSize > 65536 || compSize > 65536) continue;
    if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) continue;

    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > buf.length) continue;

    const compBuf = buf.slice(dataStart, dataStart + compSize);
    try {
      let rawBuf;
      if (method === 0) {
        rawBuf = compBuf;
      } else if (method === 8) {
        rawBuf = zlib.inflateRawSync(compBuf, { maxOutputLength: 65536 });
      } else {
        continue;
      }
      const text = rawBuf.toString('utf8');
      if (/\[Interface\]/i.test(text) && /\[Peer\]/i.test(text)) {
        results.push({ name: path.basename(entryName), content: text });
      }
    } catch {}
  }
  return results;
}

class VpnEngine extends EventEmitter {
  constructor() {
    super();
    this.ready = false;
    this.status = 'disconnected';
    this.lastError = '';
    this.routingMode = 'system';
    this.activeProfileId = '';
    this.activeEngine = '';
    this.activeTun = false;
    this.sysProxyActive = false;
    this.socksPort = 0;
    this.httpPort = 0;
    this.connectedAt = 0;
    this.exitInfo = null;
    this.probingAll = false;
    this.serviceAvailable = false;
    this._usingService = false;

    this.profiles = [];
    this.customApps = [];
    this.selectedAppIds = [];
    this.apps = [];
    this.appsLoaded = false;
    this.appsScanning = true;
    this.warpProvisioning = false;
    this._warpProvisionPromise = null;
    this.launchedApps = [];
    this.timer = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.winSaved = null;
    this.didAutoImport = false;

    this._child = null;
    this._relays = [];
    this._intentionalStop = false;
    this._connectingLock = false;
    this._offlineWaitTimer = null;
    this._healthTick = 0;
    this._failoverCount = 0;
    this._failedIds = new Set();
    this._healthFailCount = 0;

    // Traffic stats
    this._totalRx = 0;
    this._totalTx = 0;
    this._prevRx = 0;
    this._prevTx = 0;
    this._tunPrevRx = null;
    this._tunPrevTx = null;
    this._statsTimer = null;
    this._healthTimer = null;
    this._schedulerTimer = null;
    this._autoProbeBootTimer = null;
    this._autoProbeInterval = null;
    this._autoSwitchTimer = null;
    this._lastAutoSwitchAt = 0;
    this._windowWasInRange = false;
  }

  getVaultDir() {
    const dir = app.getPath('userData');
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    return dir;
  }

  getVaultPath() {
    return path.join(this.getVaultDir(), 'vault.json');
  }

  _seal(obj) {
    const json = JSON.stringify(obj);
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('تشفير Windows DPAPI غير متاح على هذا النظام.');
    }
    return safeStorage.encryptString(json).toString('base64');
  }

  _unseal(b64) {
    const raw = safeStorage.decryptString(Buffer.from(String(b64), 'base64'));
    return JSON.parse(raw);
  }

  saveVault() {
    const vaultPath = this.getVaultPath();
    const tmpPath = vaultPath + '.tmp';
    const payload = {
      v: 1,
      v2TrayDefault: true,
      didAutoImport: !!this.didAutoImport,
      routingMode: this.routingMode,
      activeProfileId: this.activeProfileId,
      customApps: this.customApps,
      selectedAppIds: this.selectedAppIds,
      timer: this.timer,
      settings: this.settings,
      winSaved: this.winSaved,
      sealedProfiles: this._seal(this.profiles)
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, vaultPath);
  }

  canUseTun() {
    return !!(this.serviceAvailable || isAdmin());
  }

  async init() {
    const svc = await pingService();
    this.serviceAvailable = svc.available;

    this._loadVault();

    // Crash recovery: if previous session died while Windows System Proxy was enabled, restore immediately!
    if (this.winSaved && this.winSaved.applied) {
      applyWinProxy(false, 0, this.winSaved.server || '');
      this.winSaved = null;
      this.saveVault();
    }

    // First-launch auto-import of existing user WireGuard configs (Downloads + WARP scratch)
    if (!this.didAutoImport) {
      this._autoImportExistingConfigs();
      this.didAutoImport = true;
      this.saveVault();
    }

    // Mark engine ready immediately so UI renders real status + skeleton loading while apps scan in background
    this.ready = true;
    this.appsScanning = true;
    this.emitState();

    // Auto-activate Cloudflare WARP in background on first launch if no servers exist yet
    if (this.profiles.length === 0) {
      this._ensureAutoWarp().catch(() => {});
    }

    // Scan real installed Windows apps asynchronously (UI displays skeleton loading until complete)
    this.refreshApps().catch(() => {});

    // Start background timers
    this._startScheduler();
    this._autoProbeBootTimer = setTimeout(() => {
      this.autoProbe(false).catch(() => {});
    }, 3000);
    if (this._autoProbeBootTimer.unref) this._autoProbeBootTimer.unref();

    this._autoProbeInterval = setInterval(() => {
      this.autoProbe(false).catch(() => {});
    }, 5 * 60 * 1000);
    if (this._autoProbeInterval.unref) this._autoProbeInterval.unref();

    // Live continuous probing & instant auto-switch to stronger server every 20s when enabled & connected
    this._autoSwitchTimer = setInterval(() => {
      if (this.settings.autoSwitchStrongest && this.status === 'connected' && this.profiles.length > 1 && !this._connectingLock) {
        this.autoProbe(true).catch(() => {});
      }
    }, 20 * 1000);
    if (this._autoSwitchTimer.unref) this._autoSwitchTimer.unref();
  }

  async _ensureAutoWarp() {
    if (this.profiles.length > 0) return this.profiles.find(p => p.kind === 'warp') || this.profiles[0];
    if (this._warpProvisionPromise) return await this._warpProvisionPromise;
    this._warpProvisionPromise = (async () => {
      this.warpProvisioning = true;
      this.emitState();
      try {
        const online = await checkInternetAvailable(3000);
        if (!online) return null;
        const prof = await registerCloudflareWarp();
        if (!this.profiles.some(p => p.kind === 'warp')) {
          this.profiles.unshift(prof);
          if (!this.activeProfileId) this.activeProfileId = prof.id;
          this.saveVault();
          this.emitState();
          this.probe(prof.id, false).catch(() => {});
        }
        return prof;
      } catch {
        return null;
      } finally {
        this.warpProvisioning = false;
        this._warpProvisionPromise = null;
        this.emitState();
      }
    })();
    return await this._warpProvisionPromise;
  }

  _loadVault() {
    const vaultPath = this.getVaultPath();
    if (!fs.existsSync(vaultPath)) return;
    try {
      const data = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
      this.didAutoImport = !!data.didAutoImport;
      if (['per_app', 'system', 'exclude'].includes(data.routingMode)) {
        this.routingMode = data.routingMode;
      }
      this.activeProfileId = cleanText(data.activeProfileId || '', 64);
      this.customApps = Array.isArray(data.customApps) ? data.customApps : [];
      this.selectedAppIds = Array.isArray(data.selectedAppIds) ? data.selectedAppIds : [];
      this.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
      if (!data.v2TrayDefault) {
        this.settings.minimizeToTray = true;
      }
      if (!this.canUseTun()) {
        this.settings.tunMode = false;
      } else if (this.routingMode === 'per_app' || this.routingMode === 'exclude') {
        this.settings.tunMode = true;
      }
      this.timer = data.timer && data.timer.enabled ? data.timer : null;
      this.winSaved = data.winSaved || null;

      if (data.sealedProfiles) {
        try {
          const list = this._unseal(data.sealedProfiles);
          if (Array.isArray(list)) {
            this.profiles = list.map(p => ({
              ...p,
              countryAr: p.countryAr || getCountryAr(p.code),
              protocol: p.protocol || (p.wg ? 'wireguard' : (p.proxy && p.proxy.type) || 'vless'),
              favorite: !!p.favorite,
              lastProbe: sanitizeLastProbe(p.lastProbe)
            }));
          }
        } catch {
          // Decryption failed (e.g. different OS Crypt key / Local State): reset didAutoImport so recovery re-imports cleanly
          this.profiles = [];
          this.didAutoImport = false;
        }
      }
    } catch {
      // Corrupt vault fallback: reset didAutoImport so first-launch configs are recovered
      this.profiles = [];
      this.didAutoImport = false;
    }
  }

  _autoImportExistingConfigs() {
    const candidateFiles = [];
    const dlDir = path.join(os.homedir(), 'Downloads');
    try {
      if (fs.existsSync(dlDir)) {
        for (const entry of fs.readdirSync(dlDir)) {
          if (/^wg-.*\.conf$/i.test(entry)) {
            candidateFiles.push(path.join(dlDir, entry));
          }
        }
      }
    } catch {}

    const existingEndpoints = new Set(this.profiles.map(p => p.endpoint.toLowerCase()));
    for (const fp of candidateFiles) {
      try {
        const raw = fs.readFileSync(fp, 'utf8');
        const prof = parseWireGuardConf(raw, path.basename(fp));
        const epKey = prof.endpoint.toLowerCase();
        if (existingEndpoints.has(epKey)) continue;
        existingEndpoints.add(epKey);
        this.profiles.push(prof);
      } catch {}
    }
  }

  // Strictly safe view — NEVER exposes privateKey, presharedKey, uuid, or password!
  _publicProfile(p) {
    return {
      id: p.id,
      name: p.name,
      code: p.code,
      countryAr: p.countryAr || getCountryAr(p.code),
      protocol: p.protocol || 'wireguard',
      kind: p.kind || 'wg',
      endpoint: p.endpoint,
      favorite: !!p.favorite,
      createdAt: p.createdAt || 0,
      lastProbe: p.lastProbe ? sanitizeLastProbe(p.lastProbe) : null
    };
  }

  getView() {
    return {
      ready: this.ready,
      status: this.status,
      lastError: this.lastError,
      isAdmin: isAdmin(),
      serviceAvailable: this.serviceAvailable,
      canTun: this.canUseTun(),
      hasWireproxy: !!getBinPath('wireproxy.exe'),
      hasSingBox: !!getBinPath('sing-box.exe'),
      routingMode: this.routingMode,
      activeProfileId: this.activeProfileId,
      activeEngine: this.activeEngine,
      activeTun: this.activeTun,
      sysProxyActive: this.sysProxyActive,
      socksPort: this.socksPort,
      httpPort: this.httpPort,
      connectedAt: this.connectedAt,
      exitInfo: this.exitInfo,
      probingAll: this.probingAll,
      warpProvisioning: this.warpProvisioning,
      appsLoaded: this.appsLoaded,
      appsScanning: this.appsScanning,
      profiles: this.profiles.map(p => this._publicProfile(p)),
      apps: this.apps,
      launchedApps: this.launchedApps.slice(-15),
      timer: this.timer ? { ...this.timer } : null,
      settings: { ...this.settings }
    };
  }

  emitState() {
    this.emit('state', this.getView());
  }

  emitToast(type, message) {
    this.emit('toast', { type, message });
  }

  async refreshApps() {
    this.appsScanning = true;
    this.emitState();
    try {
      this.apps = await scanApps(this.customApps, this.selectedAppIds, (updated) => {
        if (updated) this.emitState();
      });
    } finally {
      this.appsLoaded = true;
      this.appsScanning = false;
      this.emitState();
    }
    return this.apps;
  }

  async addCustomApp(exePath) {
    const entry = createCustomAppEntry(exePath);
    if (!this.customApps.some(a => a.exePath.toLowerCase() === entry.exePath.toLowerCase())) {
      this.customApps.push(entry);
    }
    if (!this.selectedAppIds.includes(entry.id)) {
      this.selectedAppIds.push(entry.id);
    }
    this.saveVault();
    await this.refreshApps();
    const added = this.apps.find(a => a.id === entry.id) || entry;
    return added;
  }

  async removeCustomApp(appId) {
    const id = cleanText(appId, 64);
    this.customApps = this.customApps.filter(a => a.id !== id);
    this.selectedAppIds = this.selectedAppIds.filter(x => x !== id);
    this.saveVault();
    await this.refreshApps();
  }

  async toggleApp(appId, selected) {
    const id = cleanText(appId, 64);
    const exists = this.apps.some(a => a.id === id);
    if (!exists) throw new Error('التطبيق غير موجود في القائمة.');
    const currently = this.selectedAppIds.includes(id);
    const next = typeof selected === 'boolean' ? selected : !currently;
    if (next && !currently) this.selectedAppIds.push(id);
    if (!next && currently) this.selectedAppIds = this.selectedAppIds.filter(x => x !== id);
    this.apps = this.apps.map(a => a.id === id ? { ...a, selected: next } : a);
    this.saveVault();
    this.emitState();

    if (this.status === 'connected' && this.activeTun && this.activeProfileId) {
      clearTimeout(this._tunReloadTimer);
      this._tunReloadTimer = setTimeout(() => {
        if (this.status === 'connected' && this.activeTun && this.activeProfileId && !this._connectingLock) {
          this.connect(this.activeProfileId).catch(() => {});
        }
      }, 450);
    }
  }

  importConfPaths(filePaths) {
    const added = [];
    const errors = [];
    let skipped = 0;
    const existing = new Set(this.profiles.map(p => p.endpoint.toLowerCase()));
    const addRaw = (rawText, baseName) => {
      try {
        const prof = parseWireGuardConf(rawText, baseName);
        const key = prof.endpoint.toLowerCase();
        if (existing.has(key)) { skipped++; return; }
        existing.add(key);
        this.profiles.push(prof);
        added.push(this._publicProfile(prof));
      } catch (e) {
        errors.push(`${baseName}: ${e.message}`);
      }
    };

    for (const fp of Array.isArray(filePaths) ? filePaths.slice(0, 200) : []) {
      const pStr = String(fp || '');
      const base = path.basename(pStr);
      try {
        if (/\.zip$/i.test(pStr)) {
          const entries = extractConfsFromZip(fs.readFileSync(pStr));
          if (!entries.length) {
            errors.push(`${base}: لم يتم العثور على ملفات WireGuard (.conf) صالحة داخل الأرشيف.`);
          } else {
            for (const entry of entries) addRaw(entry.content, entry.name);
          }
        } else {
          const raw = fs.readFileSync(pStr, 'utf8');
          addRaw(raw, base);
        }
      } catch (e) {
        errors.push(`${base}: ${e.message}`);
      }
    }
    if (added.length > 0) {
      this.saveVault();
      this.emitState();
      this.autoProbe(false).catch(() => {});
    }
    const countriesCount = new Set(added.map(p => p.code || 'ZZ')).size;
    return { added, skipped, errors, countriesCount };
  }

  importConfTexts(items) {
    const added = [];
    const errors = [];
    let skipped = 0;
    const existing = new Set(this.profiles.map(p => p.endpoint.toLowerCase()));
    const addRaw = (rawText, baseName) => {
      try {
        const prof = parseWireGuardConf(rawText, baseName);
        const key = prof.endpoint.toLowerCase();
        if (existing.has(key)) { skipped++; return; }
        existing.add(key);
        this.profiles.push(prof);
        added.push(this._publicProfile(prof));
      } catch (e) {
        errors.push(`${baseName}: ${e.message}`);
      }
    };

    for (const item of Array.isArray(items) ? items.slice(0, 150) : []) {
      const name = cleanText(item && item.name ? item.name : 'wireguard.conf', 96);
      if (item && item.zipB64) {
        try {
          const zipBuf = Buffer.from(String(item.zipB64), 'base64');
          const entries = extractConfsFromZip(zipBuf);
          if (!entries.length) {
            errors.push(`${name}: لم يتم العثور على ملفات .conf داخل الأرشيف.`);
          } else {
            for (const entry of entries) addRaw(entry.content, entry.name);
          }
        } catch (e) {
          errors.push(`${name}: ${e.message}`);
        }
      } else {
        const raw = String(item && item.content ? item.content : '').slice(0, 65536);
        addRaw(raw, name);
      }
    }
    if (added.length > 0) {
      this.saveVault();
      this.emitState();
      this.autoProbe(false).catch(() => {});
    }
    const countriesCount = new Set(added.map(p => p.code || 'ZZ')).size;
    return { added, skipped, errors, countriesCount };
  }

  importFolder(dirPath) {
    const collected = [];
    const walk = (dir, depth) => {
      if (depth > 2 || collected.length >= 200) return;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const ent of entries) {
        if (collected.length >= 200) break;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (!ent.name.startsWith('.')) walk(full, depth + 1);
        } else if (ent.isFile() && /\.(conf|zip)$/i.test(ent.name)) {
          try {
            const st = fs.statSync(full);
            if (/\.conf$/i.test(ent.name) && st.size <= 65536) {
              const head = fs.readFileSync(full, 'utf8');
              if (/\[Interface\]/i.test(head) && /\[Peer\]/i.test(head)) collected.push(full);
            } else if (/\.zip$/i.test(ent.name) && st.size <= 15 * 1024 * 1024) {
              collected.push(full);
            }
          } catch {}
        }
      }
    };
    if (dirPath && fs.existsSync(dirPath)) walk(String(dirPath), 0);
    if (!collected.length) return { added: [], skipped: 0, errors: [], scanned: 0, countriesCount: 0 };
    return { ...this.importConfPaths(collected), scanned: collected.length };
  }

  scanDownloadsConfs() {
    const dlDir = path.join(os.homedir(), 'Downloads');
    const paths = [];
    try {
      if (fs.existsSync(dlDir)) {
        for (const entry of fs.readdirSync(dlDir)) {
          if (!/\.conf$/i.test(entry)) continue;
          const full = path.join(dlDir, entry);
          try {
            const st = fs.statSync(full);
            if (!st.isFile() || st.size > 65536) continue;
            const head = fs.readFileSync(full, 'utf8');
            if (/\[Interface\]/i.test(head) && /\[Peer\]/i.test(head)) {
              paths.push(full);
            }
          } catch {}
        }
      }
    } catch {}
    if (!paths.length) return { added: [], skipped: 0, errors: [], scanned: 0 };
    return { ...this.importConfPaths(paths), scanned: paths.length };
  }

  importUris(rawText) {
    const { profiles, errors } = parseProxyUriList(rawText);
    const added = [];
    let skipped = 0;
    const existing = new Set(this.profiles.map(p => `${p.protocol}:${p.endpoint}`.toLowerCase()));
    for (const prof of profiles) {
      const key = `${prof.protocol}:${prof.endpoint}`.toLowerCase();
      if (existing.has(key)) { skipped++; continue; }
      existing.add(key);
      this.profiles.push(prof);
      added.push(this._publicProfile(prof));
    }
    if (added.length > 0) {
      this.saveVault();
      this.emitState();
      this.autoProbe(false).catch(() => {});
    }
    return { added, skipped, errors };
  }

  async addWarp() {
    const prof = await registerCloudflareWarp();
    this.profiles.unshift(prof);
    this.saveVault();
    this.emitState();
    this.probe(prof.id, false).catch(() => {});
    return this._publicProfile(prof);
  }

  toggleFavorite(profileId) {
    const p = this.profiles.find(x => x.id === profileId);
    if (!p) throw new Error('السيرفر غير موجود.');
    p.favorite = !p.favorite;
    this.saveVault();
    this.emitState();
  }

  renameProfile(profileId, name) {
    const p = this.profiles.find(x => x.id === profileId);
    if (!p) throw new Error('السيرفر غير موجود.');
    const clean = cleanText(name, 64);
    if (!clean) throw new Error('الاسم غير صالح.');
    p.name = clean;
    this.saveVault();
    this.emitState();
  }

  async deleteProfile(profileId) {
    const idx = this.profiles.findIndex(x => x.id === profileId);
    if (idx < 0) throw new Error('السيرفر غير موجود.');
    if (this.activeProfileId === profileId && this.status !== 'disconnected') {
      await this.disconnect();
    }
    this.profiles.splice(idx, 1);
    if (this.activeProfileId === profileId) this.activeProfileId = '';
    this.saveVault();
    this.emitState();
  }

  async setRoutingMode(mode) {
    if (!['per_app', 'system', 'exclude'].includes(mode)) {
      throw new Error('وضع التوجيه غير صالح.');
    }
    const canTun = this.canUseTun();
    if ((mode === 'per_app' || mode === 'exclude') && !canTun) {
      return { ok: false, requiresService: true, error: 'تقسيم التطبيقات الحقيقي يتطلب تثبيت خدمة الخلفية (مرة واحدة فقط — بدون رسائل موافقة بعدها).' };
    }
    this.routingMode = mode;
    if (canTun) {
      this.settings.tunMode = true;
    }
    this.saveVault();

    // Dynamically adjust active connection without dropping if possible
    if (this.status === 'connected') {
      const needsTun = this.settings.tunMode && canTun;
      if (needsTun !== this.activeTun || (needsTun && this.activeTun)) {
        await this.connect(this.activeProfileId);
      } else if (mode === 'system' && !this.activeTun) {
        this._enableSystemProxy(this.httpPort);
      } else {
        this._disableSystemProxy();
      }
    }
    this.emitState();
    return { ok: true };
  }

  async installVpnService() {
    const res = await installService();
    this.serviceAvailable = !!(res && res.ok);
    if (this.serviceAvailable) {
      this.settings.tunMode = true;
      this.saveVault();
    }
    this.emitState();
    return { ok: this.serviceAvailable };
  }

  async uninstallVpnService() {
    if (this._usingService && this.status !== 'disconnected') {
      await this.disconnect();
    }
    await uninstallService();
    this.serviceAvailable = false;
    if (!isAdmin()) this.settings.tunMode = false;
    this.saveVault();
    this.emitState();
    return { ok: true };
  }

  async updateSettings(patch) {
    if (!patch || typeof patch !== 'object') return { ok: true };
    const prevTun = this.settings.tunMode;
    const prevDoh = this.settings.dohEnabled;
    const prevMtu = this.settings.lowMtu;

    if (typeof patch.autoFailover === 'boolean') this.settings.autoFailover = patch.autoFailover;
    const prevAutoSwitch = !!this.settings.autoSwitchStrongest;
    if (typeof patch.autoSwitchStrongest === 'boolean') this.settings.autoSwitchStrongest = patch.autoSwitchStrongest;
    if (typeof patch.dohEnabled === 'boolean') this.settings.dohEnabled = patch.dohEnabled;
    if (typeof patch.lowMtu === 'boolean') this.settings.lowMtu = patch.lowMtu;
    if (typeof patch.minimizeToTray === 'boolean') this.settings.minimizeToTray = patch.minimizeToTray;
    if (patch.theme === 'dark' || patch.theme === 'light') this.settings.theme = patch.theme;

    if (typeof patch.tunMode === 'boolean') {
      if (patch.tunMode && !this.canUseTun()) {
        return { ok: false, requiresService: true, error: 'وضع النفق الحقيقي TUN يتطلب تثبيت خدمة الخلفية مرة واحدة.' };
      }
      this.settings.tunMode = patch.tunMode;
    }

    this.saveVault();
    this.emitState();

    // If user just enabled live strongest-server auto-switch while connected, probe & switch right away
    if (!prevAutoSwitch && this.settings.autoSwitchStrongest && this.status === 'connected' && this.profiles.length > 1) {
      this.autoProbe(true).catch(() => {});
    }

    // If tunnel-level settings changed while connected, smoothly reconnect to apply
    if (this.status === 'connected' && this.activeProfileId &&
        (prevTun !== this.settings.tunMode || prevDoh !== this.settings.dohEnabled || prevMtu !== this.settings.lowMtu)) {
      await this.connect(this.activeProfileId);
    }
    return { ok: true };
  }

  _enableSystemProxy(httpPort) {
    if (this.sysProxyActive && this.winSaved && this.winSaved.applied) {
      applyWinProxy(true, httpPort);
      return;
    }
    const prev = readWinProxy();
    this.winSaved = { enable: prev.enable, server: prev.server, applied: true };
    this.saveVault();
    applyWinProxy(true, httpPort);
    this.sysProxyActive = true;
  }

  _disableSystemProxy() {
    if (!this.sysProxyActive && !(this.winSaved && this.winSaved.applied)) return;
    const prevServer = this.winSaved ? this.winSaved.server : '';
    applyWinProxy(false, 0, prevServer);
    this.winSaved = null;
    this.sysProxyActive = false;
    this.saveVault();
  }

  async _spawnTunnelForProfile(profile, { tunMode = false, routingMode = 'per_app' } = {}) {
    const useSingBox = tunMode || profile.protocol !== 'wireguard';
    const innerSocks = await getFreePort();
    const innerHttp = await getFreePort();
    const outerSocks = await getFreePort();
    const outerHttp = await getFreePort();

    let tmpFile = '';
    let child = null;
    let stderrBuf = '';

    try {
      if (useSingBox && tunMode && this.serviceAvailable) {
        const selectedProcessNames = this.apps
          .filter(a => this.selectedAppIds.includes(a.id))
          .map(a => a.exeName)
          .filter(Boolean);

        const cfg = buildSingBoxConfig({
          profile,
          socksPort: innerSocks,
          httpPort: innerHttp,
          dohEnabled: this.settings.dohEnabled,
          lowMtu: this.settings.lowMtu,
          tunMode: true,
          routingMode,
          processNames: selectedProcessNames
        });

        const svcRes = await startServiceTunnel(cfg, process.pid);
        if (!svcRes || !svcRes.ok) {
          throw new Error(svcRes && svcRes.error ? `خطأ خدمة TUN: ${svcRes.error}` : 'تعذّر تشغيل النفق عبر خدمة الخلفية.');
        }

        await Promise.all([waitPort(innerSocks, 8000), waitPort(innerHttp, 8000)]);

        const onTx = (n) => { this._totalTx += n; };
        const onRx = (n) => { this._totalRx += n; };
        const socksRelay = await createMeterRelay(outerSocks, innerSocks, onTx, onRx);
        const httpRelay = await createMeterRelay(outerHttp, innerHttp, onTx, onRx);

        return {
          child: null,
          viaService: true,
          engine: 'sing-box (خدمة)',
          socksPort: outerSocks,
          httpPort: outerHttp,
          relays: [socksRelay, httpRelay]
        };
      }

      if (useSingBox) {
        const sbBin = getBinPath('sing-box.exe');
        if (!sbBin) throw new Error('ملف sing-box.exe غير موجود في مجلد bin.');
        const selectedProcessNames = this.apps
          .filter(a => this.selectedAppIds.includes(a.id))
          .map(a => a.exeName)
          .filter(Boolean);

        const cfg = buildSingBoxConfig({
          profile,
          socksPort: innerSocks,
          httpPort: innerHttp,
          dohEnabled: this.settings.dohEnabled,
          lowMtu: this.settings.lowMtu,
          tunMode,
          routingMode,
          processNames: selectedProcessNames
        });

        tmpFile = path.join(os.tmpdir(), `dvpn-sb-${crypto.randomBytes(8).toString('hex')}.json`);
        fs.writeFileSync(tmpFile, JSON.stringify(cfg), { mode: 0o600 });
        child = spawn(sbBin, ['run', '-c', tmpFile], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      } else {
        const wpBin = getBinPath('wireproxy.exe');
        if (!wpBin) throw new Error('ملف wireproxy.exe غير موجود في مجلد bin.');
        const confText = buildWireproxyConf(profile.wg, innerSocks, innerHttp, this.settings.lowMtu);
        tmpFile = path.join(os.tmpdir(), `dvpn-wp-${crypto.randomBytes(8).toString('hex')}.conf`);
        fs.writeFileSync(tmpFile, confText, { mode: 0o600 });
        child = spawn(wpBin, ['-c', tmpFile], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      }

      child.stderr.on('data', d => {
        if (stderrBuf.length < 2048) stderrBuf += d.toString('utf8');
      });

      const earlyExit = new Promise((_, reject) => {
        child.once('exit', (code) => {
          reject(new Error(`توقّف المحرك مبكراً (${code})${stderrBuf ? ': ' + stderrBuf.trim().slice(0, 140) : ''}`));
        });
        child.once('error', (err) => reject(err));
      });

      await Promise.race([
        Promise.all([waitPort(innerSocks, 8000), waitPort(innerHttp, 8000)]),
        earlyExit
      ]);

      // Immediately zero-wipe & delete temp config containing secrets!
      wipeFile(tmpFile);
      tmpFile = '';

      const onTx = (n) => { this._totalTx += n; };
      const onRx = (n) => { this._totalRx += n; };
      const socksRelay = await createMeterRelay(outerSocks, innerSocks, onTx, onRx);
      const httpRelay = await createMeterRelay(outerHttp, innerHttp, onTx, onRx);

      return {
        child,
        engine: useSingBox ? 'sing-box' : 'wireproxy',
        socksPort: outerSocks,
        httpPort: outerHttp,
        relays: [socksRelay, httpRelay]
      };
    } catch (err) {
      wipeFile(tmpFile);
      try { if (child && !child.killed) child.kill(); } catch {}
      throw err;
    }
  }

  _pickBestProfile(opts = {}) {
    let list = [...this.profiles];
    if (opts.code) {
      const c = String(opts.code).toUpperCase();
      list = list.filter(p => String(p.code || '').toUpperCase() === c);
    }
    if (opts.kind) {
      const k = String(opts.kind).toLowerCase();
      if (k === 'v2ray') list = list.filter(p => p.protocol !== 'wireguard');
      else list = list.filter(p => p.kind === k);
    }
    if (opts.excludeIds && opts.excludeIds.size) {
      const filtered = list.filter(p => !opts.excludeIds.has(p.id));
      if (filtered.length) list = filtered;
    }
    if (!list.length) return null;

    list.sort((a, b) => {
      const pa = a.lastProbe;
      const pb = b.lastProbe;
      const aOk = pa && pa.ok ? 1 : 0;
      const bOk = pb && pb.ok ? 1 : 0;
      if (aOk !== bOk) return bOk - aOk;
      const qa = pa ? pa.quality : 50;
      const qb = pb ? pb.quality : 50;
      if (qa !== qb) return qb - qa;
      const ma = pa && pa.ms ? pa.ms : 9999;
      const mb = pb && pb.ms ? pb.ms : 9999;
      return ma - mb;
    });
    return list[0];
  }

  async connect(profileId, { isFailover = false } = {}) {
    if (this._connectingLock) {
      throw new Error('جاري إنشاء اتصال بالفعل، يرجى الانتظار لحظة.');
    }
    if (this.profiles.length === 0) {
      await this._ensureAutoWarp();
    }
    let target = profileId ? this.profiles.find(p => p.id === profileId) : null;
    if (!target && this.activeProfileId) {
      target = this.profiles.find(p => p.id === this.activeProfileId) || null;
    }
    if (!target) {
      target = this._pickBestProfile();
    }
    if (!target) {
      throw new Error('لا توجد سيرفرات متاحة. أضف Cloudflare WARP أو استورد ملف .conf أو رابط V2Ray.');
    }

    this._connectingLock = true;
    this._stopOfflineWait();
    const wasConnected = this.status === 'connected';
    const prevChild = this._child;
    const prevRelays = this._relays;
    const prevUsingService = this._usingService;
    const prevActiveTun = this.activeTun;

    try {
      // Fast switch: if already connected, skip redundant slow pre-flight checks (we're already online!)
      if (!wasConnected) {
        const hasNet = await checkInternetAvailable(2500);
        if (this._intentionalStop) {
          this.status = 'disconnected';
          this.lastError = '';
          this.emitState();
          return null;
        }
        if (!hasNet) {
          throw new Error('لا يوجد اتصال بالإنترنت — تأكد من الشبكة ثم حاول مجدداً.');
        }
        const svcCheck = await pingService();
        this.serviceAvailable = svcCheck.available;
      }

      const useTun = !!(this.settings.tunMode && this.canUseTun());
      if ((this.routingMode === 'per_app' || this.routingMode === 'exclude') && !useTun) {
        const err = new Error('تقسيم التطبيقات الحقيقي يتطلب تثبيت خدمة الخلفية مرة واحدة فقط (بدون رسائل موافقة بعدها).');
        err.requiresService = true;
        throw err;
      }

      // Make-Before-Break zero-drop switchover when both old & new tunnels are non-TUN (proxy mode)!
      const makeBeforeBreak = wasConnected && !useTun && !prevActiveTun && !prevUsingService;

      if (!makeBeforeBreak) {
        await this._stopActiveTunnel(true);
      }

      this.status = isFailover ? 'reconnecting' : 'connecting';
      this.lastError = '';
      this.activeProfileId = target.id;
      this.exitInfo = null;
      this._intentionalStop = false;
      this.emitState();

      const spawned = await this._spawnTunnelForProfile(target, {
        tunMode: useTun,
        routingMode: this.routingMode
      });

      // Fast end-to-end encrypted handshake verification (~250-500ms instead of 5-10s full HTTPS trace!)
      let verify = await fastVerifyTunnel(spawned.httpPort, 2600);
      if (!verify.ok && !this._intentionalStop) {
        await new Promise(r => setTimeout(r, 300));
        if (!this._intentionalStop) {
          verify = await fastVerifyTunnel(spawned.httpPort, 2600);
        }
      }
      if (this._intentionalStop) {
        try { if (spawned.child && !spawned.child.killed) spawned.child.kill(); } catch {}
        for (const r of (spawned.relays || [])) { try { r.close(); } catch {} }
        if (spawned.viaService) { try { await stopServiceTunnel(); } catch {} }
        if (makeBeforeBreak) await this._stopActiveTunnel(false);
        return null;
      }
      if (!verify.ok) {
        try { if (spawned.child && !spawned.child.killed) spawned.child.kill(); } catch {}
        for (const r of (spawned.relays || [])) { try { r.close(); } catch {} }
        if (spawned.viaService) { try { await stopServiceTunnel(); } catch {} }
        if (!makeBeforeBreak) await this._stopActiveTunnel(true);
        const stillOnline = await checkInternetAvailable(1800);
        if (!stillOnline) {
          throw new Error('لا يوجد اتصال بالإنترنت — تأكد من الشبكة ثم حاول مجدداً.');
        }
        throw new Error('تعذّر استلام رد من سيرفر الـ VPN عبر النفق — جرّب سيرفراً آخر.');
      }

      // Swap to the verified new tunnel atomically
      this._child = spawned.child;
      this._usingService = !!spawned.viaService;
      this._relays = spawned.relays;
      this.activeEngine = spawned.engine;
      this.activeTun = useTun;
      this.socksPort = spawned.socksPort;
      this.httpPort = spawned.httpPort;

      this.connectedAt = Date.now();
      this.status = 'connected';
      this.lastError = '';
      this._healthFailCount = 0;
      this._healthTick = 0;
      if (!isFailover) {
        this._failoverCount = 0;
        this._failedIds.clear();
      }

      const { quality, status: qStatus } = computeQuality(true, verify.ms);
      target.lastProbe = sanitizeLastProbe({
        ok: true,
        quality,
        ms: verify.ms,
        ip: (target.lastProbe && target.lastProbe.ip) || '',
        loc: target.code || '',
        colo: '',
        status: qStatus,
        method: 'tunnel',
        checkedAt: Date.now()
      });

      // Reset session traffic counters
      this._totalRx = 0;
      this._totalTx = 0;
      this._prevRx = 0;
      this._prevTx = 0;
      this._tunPrevRx = null;
      this._tunPrevTx = null;

      // Apply Windows System Proxy ONLY when in 'system' mode and NOT using OS-level TUN
      if (this.routingMode === 'system' && !useTun) {
        this._enableSystemProxy(this.httpPort);
      } else {
        this._disableSystemProxy();
      }

      // In Make-Before-Break mode, tear down the old tunnel cleanly AFTER proxy already points to the new tunnel!
      if (makeBeforeBreak) {
        for (const r of (prevRelays || [])) { try { r.close(); } catch {} }
        try { if (prevChild && !prevChild.killed) prevChild.kill(); } catch {}
      }

      this.saveVault();
      this.emitState();

      // Fetch full Exit IP & country asynchronously in background without delaying "Connected" state!
      this._refreshExitInfo(target.id, this.httpPort).catch(() => {});

      // Watch for unexpected exit -> Auto-Failover
      if (this._child) {
        const boundChild = this._child;
        boundChild.once('exit', () => {
          if (this._child !== boundChild) return;
          if (this._intentionalStop) return;
          this._handleUnexpectedDrop('انقطع اتصال النفق بشكل غير متوقع.');
        });
      }

      this._startTelemetry();
      this._startHealthCheck();

      return this._publicProfile(target);
    } catch (err) {
      await this._stopActiveTunnel(true).catch(() => {});
      this.status = 'error';
      this.lastError = err.message || 'فشل الاتصال بالسيرفر.';
      this._disableSystemProxy();
      this.emitState();
      throw err;
    } finally {
      this._connectingLock = false;
    }
  }

  async connectFastest(opts = {}) {
    if (this.profiles.length === 0) {
      await this._ensureAutoWarp();
    }
    const hasFresh = this.profiles.some(p => p.lastProbe && (Date.now() - p.lastProbe.checkedAt) < 10 * 60 * 1000);
    if (!hasFresh && this.profiles.length > 0) {
      await this.autoProbe(true);
    }
    const best = this._pickBestProfile(opts);
    if (!best) throw new Error('لا يوجد سيرفر متاح مطابق للخيار المحدد.');
    const prof = await this.connect(best.id);
    return prof;
  }

  async _refreshExitInfo(profileId, httpPort) {
    const res = await checkViaHttpProxy(httpPort);
    if (this.status !== 'connected' || this.activeProfileId !== profileId) return res;
    if (res.ok) {
      this.exitInfo = {
        ip: res.ip,
        loc: res.loc,
        colo: res.colo,
        ms: res.ms,
        checkedAt: Date.now()
      };
      const prof = this.profiles.find(p => p.id === profileId);
      if (prof) {
        if ((prof.code === 'WG' || prof.code === 'INTL') && res.loc && COUNTRIES[res.loc.toUpperCase()]) {
          prof.code = res.loc.toUpperCase();
          prof.countryAr = getCountryAr(prof.code);
        }
        const { quality, status } = computeQuality(true, res.ms);
        prof.lastProbe = sanitizeLastProbe({
          ok: true,
          quality,
          ms: res.ms,
          ip: res.ip,
          loc: res.loc,
          colo: res.colo,
          status,
          method: 'tunnel',
          checkedAt: Date.now()
        });
        this.saveVault();
      }
      this.emitState();
    }
    return res;
  }

  async _handleUnexpectedDrop(reason) {
    const failedId = this.activeProfileId;
    await this._stopActiveTunnel(true);

    // If the entire device lost internet, enter clean offline-wait instead of looping failover
    const online = await checkInternetAvailable(2200);
    if (!online) {
      this._enterOfflineWait(failedId);
      return;
    }

    if (this.settings.autoFailover && this._failoverCount < 3 && this.profiles.length > 0) {
      this._failoverCount++;
      if (failedId) this._failedIds.add(failedId);
      const next = this._pickBestProfile({ excludeIds: this._failedIds });
      if (next) {
        this.emitToast('warn', `${reason} جاري التبديل التلقائي إلى ${next.name}...`);
        try {
          await this.connect(next.id, { isFailover: true });
          this.emitToast('success', `تم التبديل التلقائي بنجاح إلى ${next.name}`);
          return;
        } catch {}
      }
    }

    this.status = 'error';
    this.lastError = reason;
    this.emitState();
    this.emitToast('error', reason);
  }

  async _enterOfflineWait(profileId) {
    if (this._offlineWaitTimer) return;
    await this._stopActiveTunnel(true);
    this._intentionalStop = false;
    this.activeProfileId = profileId || this.activeProfileId;
    this.status = 'reconnecting';
    this.lastError = 'انقطع الاتصال بالإنترنت — بانتظار عودة الشبكة...';
    this.exitInfo = null;
    this.emitState();
    this.emit('stats', {
      connected: false,
      activeProfileId: this.activeProfileId,
      rxBps: 0,
      txBps: 0,
      totalRx: 0,
      totalTx: 0,
      uptimeMs: 0,
      connectedAt: 0
    });
    this.emitToast('warn', 'انقطع الاتصال بالإنترنت — تم إيقاف حالة الاتصال مؤقتاً وبانتظار عودة الشبكة...');

    let checking = false;
    this._offlineWaitTimer = setInterval(async () => {
      if (this._intentionalStop || this.status !== 'reconnecting') {
        this._stopOfflineWait();
        return;
      }
      if (checking) return;
      checking = true;
      try {
        const backOnline = await checkInternetAvailable(2400);
        if (backOnline && !this._intentionalStop && this.status === 'reconnecting') {
          this._stopOfflineWait();
          this.emitToast('info', 'عاد الاتصال بالإنترنت — جاري إعادة تشغيل نفق الـ VPN...');
          this.connect(this.activeProfileId || undefined, { isFailover: true }).catch(() => {});
        }
      } finally {
        checking = false;
      }
    }, 4000);
    if (this._offlineWaitTimer.unref) this._offlineWaitTimer.unref();
  }

  _stopOfflineWait() {
    if (this._offlineWaitTimer) {
      clearInterval(this._offlineWaitTimer);
      this._offlineWaitTimer = null;
    }
  }

  async _stopActiveTunnel(silent = false) {
    this._intentionalStop = true;
    this._stopTelemetry();
    this._stopHealthCheck();
    this._disableSystemProxy();

    for (const r of this._relays) {
      try { r.close(); } catch {}
    }
    this._relays = [];

    if (this._usingService) {
      this._usingService = false;
      await stopServiceTunnel().catch(() => {});
    }

    if (this._child) {
      const c = this._child;
      this._child = null;
      try {
        if (!c.killed) c.kill();
      } catch {}
    }

    this.activeEngine = '';
    this.activeTun = false;
    this.socksPort = 0;
    this.httpPort = 0;
    this.connectedAt = 0;
    this.exitInfo = null;
    if (!silent) {
      this.status = 'disconnected';
      this.lastError = '';
      this.emitState();
    }
  }

  async disconnect() {
    this._stopOfflineWait();
    this._failoverCount = 0;
    this._failedIds.clear();
    if (this.timer && this.timer.enabled && this.timer.type === 'duration' && this.timer.action === 'disconnect') {
      this.timer = null;
      this.saveVault();
    }
    await this._stopActiveTunnel(false);
    this.emit('stats', {
      connected: false,
      activeProfileId: '',
      rxBps: 0,
      txBps: 0,
      totalRx: 0,
      totalTx: 0,
      uptimeMs: 0,
      connectedAt: 0
    });
  }

  _startTelemetry() {
    this._stopTelemetry();
    this._statsTimer = setInterval(() => {
      if (this.status !== 'connected') return;

      if (this.activeTun && process.platform === 'win32') {
        this._pollTunAdapterStats();
      }

      const rxBps = Math.max(0, this._totalRx - this._prevRx);
      const txBps = Math.max(0, this._totalTx - this._prevTx);
      this._prevRx = this._totalRx;
      this._prevTx = this._totalTx;

      this.emit('stats', {
        connected: true,
        activeProfileId: this.activeProfileId,
        rxBps,
        txBps,
        totalRx: this._totalRx,
        totalTx: this._totalTx,
        uptimeMs: this.connectedAt ? Math.max(0, Date.now() - this.connectedAt) : 0,
        connectedAt: this.connectedAt
      });
    }, 1000);
    if (this._statsTimer.unref) this._statsTimer.unref();
  }

  _pollTunAdapterStats() {
    if (this._usingService) {
      pingService().then((st) => {
        if (!st || !st.available) return;
        if (!st.running && this.status === 'connected' && !this._intentionalStop) {
          this._handleUnexpectedDrop('توقّفت خدمة النفق بشكل غير متوقع.');
          return;
        }
        const r = Number(st.rxBytes) || 0;
        const s = Number(st.txBytes) || 0;
        if (this._tunPrevRx !== null && r >= this._tunPrevRx) this._totalRx += (r - this._tunPrevRx);
        if (this._tunPrevTx !== null && s >= this._tunPrevTx) this._totalTx += (s - this._tunPrevTx);
        this._tunPrevRx = r;
        this._tunPrevTx = s;
      }).catch(() => {});
      return;
    }
    const ps = "(Get-NetAdapterStatistics -Name 'DeraaVPN' -ErrorAction SilentlyContinue | Select-Object ReceivedBytes,SentBytes | ConvertTo-Json -Compress)";
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], {
      windowsHide: true,
      timeout: 1800
    }, (err, stdout) => {
      if (err || !stdout) return;
      try {
        const d = JSON.parse(String(stdout).trim());
        const r = Number(d.ReceivedBytes) || 0;
        const s = Number(d.SentBytes) || 0;
        if (this._tunPrevRx !== null && r >= this._tunPrevRx) {
          this._totalRx += (r - this._tunPrevRx);
        }
        if (this._tunPrevTx !== null && s >= this._tunPrevTx) {
          this._totalTx += (s - this._tunPrevTx);
        }
        this._tunPrevRx = r;
        this._tunPrevTx = s;
      } catch {}
    });
  }

  _stopTelemetry() {
    if (this._statsTimer) {
      clearInterval(this._statsTimer);
      this._statsTimer = null;
    }
  }

  _startHealthCheck() {
    this._stopHealthCheck();
    this._healthTick = 0;
    let inFlight = false;
    this._healthTimer = setInterval(async () => {
      if (this.status !== 'connected' || !this.httpPort) return;
      this._healthTick++;

      // Fast 0ms check every 4 seconds: detect Wi-Fi / Ethernet disconnect IMMEDIATELY!
      if (!hasLocalNetworkInterface()) {
        this._enterOfflineWait(this.activeProfileId);
        return;
      }

      // Full end-to-end tunnel liveness check every 16 seconds (4 * 4s)
      if (this._healthTick % 4 !== 0 || inFlight) return;
      inFlight = true;
      try {
        const res = await checkViaHttpProxy(this.httpPort, 5000);
        if (this.status !== 'connected') return;
        if (res.ok) {
          this._healthFailCount = 0;
          if (!this.exitInfo || !this.exitInfo.ip) {
            this.exitInfo = { ip: res.ip, loc: res.loc, colo: res.colo, ms: res.ms, checkedAt: Date.now() };
            this.emitState();
          }
        } else {
          const online = await checkInternetAvailable(2200);
          if (this.status !== 'connected') return;
          if (!online) {
            this._enterOfflineWait(this.activeProfileId);
            return;
          }
          this._healthFailCount++;
          if (this._healthFailCount >= 2) {
            this._handleUnexpectedDrop('فقد الاتصال بالإنترنت عبر النفق النشط.');
          }
        }
      } finally {
        inFlight = false;
      }
    }, 4000);
    if (this._healthTimer.unref) this._healthTimer.unref();
  }

  _stopHealthCheck() {
    if (this._healthTimer) {
      clearInterval(this._healthTimer);
      this._healthTimer = null;
    }
  }

  async launchAppViaVpn(appId) {
    const appEntry = this.apps.find(a => a.id === appId);
    if (!appEntry) throw new Error('التطبيق غير موجود.');
    if (!appEntry.exePath) throw new Error(`لم يتم العثور على مسار ${appEntry.name}. يمكنك إضافته يدوياً عبر اختيار ملف .exe.`);

    // Ensure VPN tunnel is running WITHOUT touching Windows System Proxy!
    if (this.status !== 'connected') {
      const prevMode = this.routingMode;
      if (this.routingMode === 'system') {
        this.routingMode = 'per_app';
        this.saveVault();
      }
      await this.connect(this.activeProfileId || undefined);
      if (prevMode === 'system') {
        this.emitToast('info', 'تم تشغيل النفق بوضع التطبيقات المعزولة لحماية باقي النظام.');
      }
    }

    const launched = launchIsolatedApp(appEntry, {
      httpPort: this.httpPort,
      socksPort: this.socksPort,
      userDataDir: this.getVaultDir()
    });
    this.launchedApps.push(launched);
    if (this.launchedApps.length > 25) this.launchedApps.shift();
    if (!this.selectedAppIds.includes(appEntry.id)) {
      this.selectedAppIds.push(appEntry.id);
      this.apps = this.apps.map(a => a.id === appEntry.id ? { ...a, selected: true } : a);
      this.saveVault();
    }
    this.emitState();
    return {
      ok: true,
      pid: launched.pid,
      app: appEntry,
      httpPort: this.httpPort,
      socksPort: this.socksPort
    };
  }

  async probe(profileId, deep = false) {
    const prof = this.profiles.find(p => p.id === profileId);
    if (!prof) throw new Error('السيرفر غير موجود.');

    // If this server is currently connected, check directly through its active tunnel
    if (this.status === 'connected' && this.activeProfileId === prof.id && this.httpPort) {
      const res = await this._refreshExitInfo(prof.id, this.httpPort);
      return prof.lastProbe || sanitizeLastProbe({ ...res, ...computeQuality(res.ok, res.ms), method: 'tunnel', checkedAt: Date.now() });
    }

    if (deep) {
      // Spin up a quick isolated temporary tunnel (no sys proxy, no TUN), test trace, tear down
      let temp = null;
      try {
        temp = await this._spawnTunnelForProfile(prof, { tunMode: false, routingMode: 'per_app' });
        const res = await checkViaHttpProxy(temp.httpPort);
        const { quality, status } = computeQuality(res.ok, res.ms);
        prof.lastProbe = sanitizeLastProbe({
          ok: res.ok,
          quality,
          ms: res.ms,
          ip: res.ip,
          loc: res.loc || prof.code,
          colo: res.colo,
          status,
          method: 'tunnel',
          checkedAt: Date.now(),
          error: res.error
        });
      } catch (err) {
        prof.lastProbe = sanitizeLastProbe({
          ok: false,
          quality: 0,
          ms: 0,
          status: 'offline',
          method: 'tunnel',
          checkedAt: Date.now(),
          error: err.message
        });
      } finally {
        if (temp) {
          for (const r of temp.relays) { try { r.close(); } catch {} }
          try { if (temp.child && !temp.child.killed) temp.child.kill(); } catch {}
        }
      }
      this.saveVault();
      this.emitState();
      return prof.lastProbe;
    }

    const res = await probeEndpoint(prof.endpoint, prof.code);
    const { quality, status } = computeQuality(res.ok, res.ms);
    prof.lastProbe = sanitizeLastProbe({
      ok: res.ok,
      quality,
      ms: res.ms,
      ip: res.ip,
      loc: res.loc,
      colo: res.colo,
      status,
      method: 'ping',
      checkedAt: Date.now(),
      error: res.error
    });
    this.saveVault();
    this.emitState();
    return prof.lastProbe;
  }

  async autoProbe(force = false) {
    if (this.probingAll) return { ok: true, alreadyRunning: true };
    const staleMs = 3 * 60 * 1000;
    const now = Date.now();
    const targets = this.profiles.filter(p => force || !p.lastProbe || (now - p.lastProbe.checkedAt) >= staleMs);
    if (!targets.length) return { ok: true, skipped: true };

    this.probingAll = true;
    this.emitState();

    const results = {};
    let idx = 0;
    let lastEmit = Date.now();
    const concurrency = Math.min(8, targets.length);

    const worker = async () => {
      while (idx < targets.length) {
        const prof = targets[idx++];
        const r = await probeEndpoint(prof.endpoint, prof.code);
        const { quality, status } = computeQuality(r.ok, r.ms);
        const prevIp = (this.status === 'connected' && this.activeProfileId === prof.id && this.exitInfo && this.exitInfo.ip)
          ? this.exitInfo.ip
          : (prof.lastProbe && prof.lastProbe.ip) || '';
        prof.lastProbe = sanitizeLastProbe({
          ...r,
          ip: r.ip || prevIp,
          quality,
          status,
          method: 'ping',
          checkedAt: Date.now()
        });
        results[prof.id] = prof.lastProbe;
        if (Date.now() - lastEmit >= 600) {
          lastEmit = Date.now();
          this.emitState();
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      this.saveVault();
    } finally {
      this.probingAll = false;
      this.emitState();
    }

    await this._maybeSwitchToStrongest();
    return { ok: true, results };
  }

  async _maybeSwitchToStrongest() {
    if (!this.settings.autoSwitchStrongest) return false;
    if (this.status !== 'connected' || this._connectingLock || this.profiles.length < 2) return false;

    const cur = this.profiles.find(p => p.id === this.activeProfileId);
    const best = this._pickBestProfile();
    if (!best || !best.lastProbe || !best.lastProbe.ok) return false;
    if (cur && best.id === cur.id) return false;

    const curOk = !!(cur && cur.lastProbe && cur.lastProbe.ok);
    const curQ = cur && cur.lastProbe ? (cur.lastProbe.quality || 0) : 0;
    const curMs = cur && cur.lastProbe && cur.lastProbe.ms > 0 ? cur.lastProbe.ms : 9999;
    const bestQ = best.lastProbe.quality || 0;
    const bestMs = best.lastProbe.ms > 0 ? best.lastProbe.ms : 9999;

    // Ignore physically impossible <12ms local TUN echo
    if (bestMs < 12) return false;

    // 20s cooldown between healthy switches to prevent ping-pong flapping
    if (curOk && (Date.now() - this._lastAutoSwitchAt) < 20000) return false;

    const isClearlyStronger =
      !curOk ||
      (bestQ >= curQ + 8) ||
      (bestQ > curQ && (curMs - bestMs) >= 35) ||
      ((curMs - bestMs) >= 60 && bestQ >= curQ);

    if (!isClearlyStronger) return false;

    this._lastAutoSwitchAt = Date.now();
    this.emitToast('info', `تم اكتشاف سيرفر أقوى (${best.countryAr} · ${bestMs}ms) — جاري التبديل تلقائياً...`);
    try {
      await this.connect(best.id, { isFailover: true });
      return true;
    } catch {
      return false;
    }
  }

  async diagnostics() {
    const [direct, vpn] = await Promise.all([
      checkDirectTrace(),
      this.status === 'connected' && this.httpPort ? checkViaHttpProxy(this.httpPort) : Promise.resolve(null)
    ]);

    const checks = [
      {
        id: 'dpapi',
        label: 'تشفير الخزينة عبر Windows DPAPI',
        ok: safeStorage.isEncryptionAvailable(),
        detail: 'جميع المفاتيح مشفّرة داخل %APPDATA%\\deraa-vpn'
      },
      {
        id: 'loopback',
        label: 'الربط المحلي المعزول 127.0.0.1 فقط',
        ok: true,
        detail: this.httpPort ? `HTTP :${this.httpPort} · SOCKS5 :${this.socksPort}` : 'منافذ ديناميكية محلية فقط'
      },
      {
        id: 'wipe',
        label: 'مسح صفري فوري لملفات الإعداد المؤقتة',
        ok: true,
        detail: 'يتم تصفير وحذف الملف المؤقت فور فتح النفق'
      },
      {
        id: 'doh',
        label: 'تشفير DNS عبر DoH (1.1.1.1)',
        ok: !!this.settings.dohEnabled,
        detail: this.settings.dohEnabled ? 'مفعّل لمقاومة حجب DNS والـ DPI' : 'معطّل حالياً'
      },
      {
        id: 'failover',
        label: 'التبديل التلقائي عند الانقطاع (Auto-Failover)',
        ok: !!this.settings.autoFailover,
        detail: this.settings.autoFailover ? 'مفعّل لحماية استمرارية الاتصال' : 'معطّل حالياً'
      },
      {
        id: 'service',
        label: 'خدمة الخلفية الآمنة (بدون رسائل موافقة ويندوز)',
        ok: !!this.serviceAvailable,
        detail: this.serviceAvailable ? 'DeraaVpnService نشطة (توجيه TUN بدون UAC)' : 'غير مثبّتة — ثبّتها مرة واحدة من الإعدادات'
      },
      {
        id: 'ip_mask',
        label: 'إخفاء عنوان الـ IP الحقيقي',
        ok: !!(vpn && vpn.ok && (!direct.ok || vpn.ip !== direct.ip)),
        detail: vpn && vpn.ok ? `عنوان النفق: ${vpn.ip} (${vpn.loc || '—'})` : 'غير متصل حالياً'
      }
    ];

    return { ok: true, direct, vpn, checks };
  }

  async setTimer(cfg) {
    if (!cfg || typeof cfg !== 'object') throw new Error('إعدادات المؤقت غير صالحة.');
    if (cfg.type === 'duration') {
      const minutes = Math.round(Number(cfg.minutes));
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
        throw new Error('مدة المؤقت يجب أن تكون بين 1 و 1440 دقيقة.');
      }
      const action = cfg.action === 'connect' ? 'connect' : 'disconnect';
      const profileId = cleanText(cfg.profileId || this.activeProfileId || '', 64);
      this.timer = {
        enabled: true,
        type: 'duration',
        action,
        minutes,
        endsAt: Date.now() + minutes * 60 * 1000,
        startTime: '',
        endTime: '',
        daily: false,
        profileId
      };
      this.saveVault();
      this.emitState();

      // Auto-connect immediately when user starts a "run for X minutes then disconnect" timer while disconnected!
      if (action === 'disconnect' && this.status === 'disconnected') {
        try {
          if (profileId && this.profiles.some(p => p.id === profileId)) {
            await this.connect(profileId);
          } else {
            await this.connectFastest();
          }
          // Reset countdown after tunnel is live so the user gets the full requested duration
          if (this.timer && this.timer.enabled && this.timer.type === 'duration') {
            this.timer.endsAt = Date.now() + minutes * 60 * 1000;
            this.saveVault();
            this.emitState();
          }
        } catch (err) {
          // Never leave a timer counting down on nothing if connect failed
          this.timer = null;
          this.saveVault();
          this.emitState();
          throw err;
        }
      } else if (action === 'disconnect' && this.status === 'connected' && profileId && profileId !== this.activeProfileId && this.profiles.some(p => p.id === profileId)) {
        // User explicitly picked a different server for the timed session
        try {
          await this.connect(profileId);
          if (this.timer && this.timer.enabled && this.timer.type === 'duration') {
            this.timer.endsAt = Date.now() + minutes * 60 * 1000;
            this.saveVault();
            this.emitState();
          }
        } catch (err) {
          this.timer = null;
          this.saveVault();
          this.emitState();
          throw err;
        }
      }
      return;
    } else if (cfg.type === 'window') {
      const startTime = String(cfg.startTime || '').trim();
      const endTime = String(cfg.endTime || '').trim();
      if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime) || startTime === endTime) {
        throw new Error('أوقات الجدولة غير صالحة (استخدم صيغة HH:MM).');
      }
      const profileId = cleanText(cfg.profileId || this.activeProfileId || '', 64);
      this.timer = {
        enabled: true,
        type: 'window',
        action: 'connect',
        minutes: 0,
        endsAt: 0,
        startTime,
        endTime,
        daily: !!cfg.daily,
        profileId
      };
      this._windowWasInRange = false;
    } else {
      throw new Error('نوع المؤقت غير معروف.');
    }
    this.saveVault();
    this.emitState();
    await this._tickScheduler();
  }

  cancelTimer() {
    this.timer = null;
    this._windowWasInRange = false;
    this.saveVault();
    this.emitState();
  }

  _startScheduler() {
    if (this._schedulerTimer) clearInterval(this._schedulerTimer);
    this._schedulerTimer = setInterval(() => {
      this._tickScheduler().catch(() => {});
    }, 1000);
    if (this._schedulerTimer.unref) this._schedulerTimer.unref();
  }

  async _tickScheduler() {
    if (!this.timer || !this.timer.enabled) return;
    const t = this.timer;

    if (t.type === 'duration') {
      if (Date.now() >= t.endsAt) {
        const action = t.action;
        const profId = t.profileId;
        this.timer = null;
        this.saveVault();
        this.emitState();
        if (action === 'disconnect' && this.status !== 'disconnected') {
          await this.disconnect();
          this.emitToast('info', 'انتهى المؤقت — تم فصل الـ VPN تلقائياً.');
        } else if (action === 'connect' && this.status === 'disconnected') {
          try {
            await this.connect(profId || undefined);
            this.emitToast('success', 'انتهى المؤقت — تم تشغيل الـ VPN تلقائياً.');
          } catch (e) {
            this.emitToast('error', `فشل التشغيل المجدول: ${e.message}`);
          }
        }
      }
    } else if (t.type === 'window') {
      const inRange = isInTimeWindow(t.startTime, t.endTime);
      if (inRange && !this._windowWasInRange) {
        this._windowWasInRange = true;
        if (this.status === 'disconnected') {
          try {
            await this.connect(t.profileId || undefined);
            this.emitToast('success', `بدأت الجدولة (${t.startTime}) — تم تشغيل الـ VPN.`);
          } catch (e) {
            this.emitToast('error', `فشل التشغيل المجدول: ${e.message}`);
          }
        }
      } else if (!inRange && this._windowWasInRange) {
        this._windowWasInRange = false;
        if (this.status !== 'disconnected') {
          await this.disconnect();
          this.emitToast('info', `انتهت فترة الجدولة (${t.endTime}) — تم فصل الـ VPN.`);
        }
        if (!t.daily) {
          this.timer = null;
          this.saveVault();
          this.emitState();
        }
      }
    }
  }

  async shutdown() {
    this._stopOfflineWait();
    if (this._autoProbeBootTimer) { clearTimeout(this._autoProbeBootTimer); this._autoProbeBootTimer = null; }
    if (this._autoProbeInterval) { clearInterval(this._autoProbeInterval); this._autoProbeInterval = null; }
    if (this._autoSwitchTimer) { clearInterval(this._autoSwitchTimer); this._autoSwitchTimer = null; }
    if (this._schedulerTimer) { clearInterval(this._schedulerTimer); this._schedulerTimer = null; }
    await this._stopActiveTunnel(true);
  }
}

module.exports = { VpnEngine, hasLocalNetworkInterface, checkInternetAvailable };
