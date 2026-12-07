'use strict';

const crypto = require('crypto');

const COUNTRIES = {
  US: { ar: 'الولايات المتحدة', aliases: ['united states', 'usa', 'america', 'new york', 'dallas', 'miami', 'los angeles', 'chicago', 'seattle'] },
  NL: { ar: 'هولندا', aliases: ['netherlands', 'holland', 'amsterdam'] },
  JP: { ar: 'اليابان', aliases: ['japan', 'tokyo', 'osaka'] },
  CA: { ar: 'كندا', aliases: ['canada', 'toronto', 'montreal', 'vancouver'] },
  CH: { ar: 'سويسرا', aliases: ['switzerland', 'zurich', 'geneva'] },
  SG: { ar: 'سنغافورة', aliases: ['singapore'] },
  NO: { ar: 'النرويج', aliases: ['norway', 'oslo'] },
  PL: { ar: 'بولندا', aliases: ['poland', 'warsaw'] },
  RO: { ar: 'رومانيا', aliases: ['romania', 'bucharest'] },
  MX: { ar: 'المكسيك', aliases: ['mexico'] },
  DE: { ar: 'ألمانيا', aliases: ['germany', 'frankfurt', 'berlin', 'munich', 'nuremberg'] },
  GB: { ar: 'بريطانيا', aliases: ['united kingdom', 'uk', 'britain', 'london', 'manchester'] },
  FR: { ar: 'فرنسا', aliases: ['france', 'paris', 'marseille'] },
  SE: { ar: 'السويد', aliases: ['sweden', 'stockholm'] },
  IT: { ar: 'إيطاليا', aliases: ['italy', 'milan', 'rome'] },
  ES: { ar: 'إسبانيا', aliases: ['spain', 'madrid', 'barcelona'] },
  TR: { ar: 'تركيا', aliases: ['turkey', 'turkiye', 'istanbul', 'ankara'] },
  AE: { ar: 'الإمارات', aliases: ['uae', 'emirates', 'dubai', 'abu dhabi'] },
  AU: { ar: 'أستراليا', aliases: ['australia', 'sydney', 'melbourne'] },
  BR: { ar: 'البرازيل', aliases: ['brazil', 'sao paulo'] },
  IN: { ar: 'الهند', aliases: ['india', 'mumbai', 'bangalore'] },
  KR: { ar: 'كوريا الجنوبية', aliases: ['south korea', 'korea', 'seoul'] },
  HK: { ar: 'هونغ كونغ', aliases: ['hong kong'] },
  TW: { ar: 'تايوان', aliases: ['taiwan', 'taipei'] },
  AT: { ar: 'النمسا', aliases: ['austria', 'vienna'] },
  BE: { ar: 'بلجيكا', aliases: ['belgium', 'brussels'] },
  CZ: { ar: 'التشيك', aliases: ['czech', 'prague'] },
  DK: { ar: 'الدنمارك', aliases: ['denmark', 'copenhagen'] },
  FI: { ar: 'فنلندا', aliases: ['finland', 'helsinki'] },
  IE: { ar: 'أيرلندا', aliases: ['ireland', 'dublin'] },
  PT: { ar: 'البرتغال', aliases: ['portugal', 'lisbon'] },
  UA: { ar: 'أوكرانيا', aliases: ['ukraine', 'kyiv'] },
  ZA: { ar: 'جنوب أفريقيا', aliases: ['south africa', 'johannesburg'] },
  SA: { ar: 'السعودية', aliases: ['saudi', 'riyadh', 'jeddah'] },
  EG: { ar: 'مصر', aliases: ['egypt', 'cairo'] },
  JO: { ar: 'الأردن', aliases: ['jordan', 'amman'] },
  KW: { ar: 'الكويت', aliases: ['kuwait'] },
  QA: { ar: 'قطر', aliases: ['qatar', 'doha'] },
  BH: { ar: 'البحرين', aliases: ['bahrain'] },
  OM: { ar: 'عُمان', aliases: ['oman'] },
  LB: { ar: 'لبنان', aliases: ['lebanon', 'beirut'] },
  IQ: { ar: 'العراق', aliases: ['iraq', 'baghdad'] },
  SY: { ar: 'سوريا', aliases: ['syria', 'damascus'] },
  GR: { ar: 'اليونان', aliases: ['greece', 'athens'] },
  BG: { ar: 'بلغاريا', aliases: ['bulgaria', 'sofia'] },
  HU: { ar: 'المجر', aliases: ['hungary', 'budapest'] },
  SK: { ar: 'سلوفاكيا', aliases: ['slovakia'] },
  SI: { ar: 'سلوفينيا', aliases: ['slovenia'] },
  HR: { ar: 'كرواتيا', aliases: ['croatia'] },
  RS: { ar: 'صربيا', aliases: ['serbia'] },
  LT: { ar: 'ليتوانيا', aliases: ['lithuania'] },
  LV: { ar: 'لاتفيا', aliases: ['latvia'] },
  EE: { ar: 'إستونيا', aliases: ['estonia'] },
  LU: { ar: 'لوكسمبورغ', aliases: ['luxembourg'] },
  IS: { ar: 'آيسلندا', aliases: ['iceland'] },
  CY: { ar: 'قبرص', aliases: ['cyprus'] },
  MD: { ar: 'مولدوفا', aliases: ['moldova'] },
  AL: { ar: 'ألبانيا', aliases: ['albania'] },
  IL: { ar: 'إسرائيل', aliases: [] },
  RU: { ar: 'روسيا', aliases: ['russia', 'moscow'] },
  MY: { ar: 'ماليزيا', aliases: ['malaysia'] },
  ID: { ar: 'إندونيسيا', aliases: ['indonesia', 'jakarta'] },
  TH: { ar: 'تايلاند', aliases: ['thailand', 'bangkok'] },
  VN: { ar: 'فيتنام', aliases: ['vietnam'] },
  PH: { ar: 'الفلبين', aliases: ['philippines'] },
  NZ: { ar: 'نيوزيلندا', aliases: ['new zealand', 'auckland'] },
  AR: { ar: 'الأرجنتين', aliases: ['argentina'] },
  CL: { ar: 'تشيلي', aliases: ['chile'] },
  CO: { ar: 'كولومبيا', aliases: ['colombia'] },
  WARP: { ar: 'Cloudflare WARP', aliases: ['cloudflare', 'warp'] }
};

const WG_KEY_RE = /^[A-Za-z0-9+/]{42,44}={0,2}$/;
const IPV4_CIDR_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\/(?:[0-9]|[12]\d|3[0-2]))?$/;
const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const ENDPOINT_RE = /^(?:[A-Za-z0-9.\-]+|\[[0-9a-fA-F:]+\]):\d{1,5}$/;
const HOST_SAFE_RE = /^(?:[A-Za-z0-9.\-]+|[0-9a-fA-F:]+)$/;
const CTRL_RE = /[\r\n\0\x00-\x1f]/;

function cleanText(s, maxLen = 128) {
  return String(s || '').replace(CTRL_RE, '').trim().slice(0, maxLen);
}

function getCountryAr(code) {
  const c = String(code || '').toUpperCase();
  if (COUNTRIES[c]) return COUNTRIES[c].ar;
  if (c === 'VLESS' || c === 'TROJAN' || c === 'SS' || c === 'VMESS') return 'سيرفر V2Ray';
  return 'سيرفر دولي';
}

function extractFlagIso(text) {
  const s = String(text || '');
  const chars = Array.from(s);
  for (let i = 0; i < chars.length - 1; i++) {
    const a = chars[i].codePointAt(0);
    const b = chars[i + 1].codePointAt(0);
    if (a >= 0x1F1E6 && a <= 0x1F1FF && b >= 0x1F1E6 && b <= 0x1F1FF) {
      const code = String.fromCharCode(65 + (a - 0x1F1E6)) + String.fromCharCode(65 + (b - 0x1F1E6));
      if (COUNTRIES[code]) return code;
    }
  }
  return '';
}

function detectCountryCode(hint, fallback = 'INTL') {
  const s = String(hint || '');
  if (/\bwarp\b|cloudflareclient/i.test(s)) return 'WARP';
  const fromFlag = extractFlagIso(s);
  if (fromFlag) return fromFlag;
  const lower = s.toLowerCase();
  for (const [code, meta] of Object.entries(COUNTRIES)) {
    if (code === 'WARP') continue;
    for (const alias of meta.aliases || []) {
      if (alias.length >= 3 && lower.includes(alias)) return code;
    }
  }
  const m = /(?:^|[^A-Za-z])([A-Z]{2})(?:-FREE|[-_\s#\d]|$)/i.exec(s);
  if (m) {
    const cand = m[1].toUpperCase();
    if (COUNTRIES[cand]) return cand;
  }
  return fallback;
}

function parseEndpointHostPort(endpoint) {
  const s = String(endpoint || '').trim();
  const m6 = /^\[([0-9a-fA-F:]+)\]:(\d{1,5})$/.exec(s);
  if (m6) return { host: m6[1], port: Number(m6[2]) };
  const idx = s.lastIndexOf(':');
  if (idx < 1) return { host: '', port: 0 };
  return { host: s.slice(0, idx), port: Number(s.slice(idx + 1)) || 0 };
}

function validateHostPort(host, port) {
  const h = cleanText(host, 253).replace(/^\[|\]$/g, '');
  const p = Number(port);
  if (!h || !HOST_SAFE_RE.test(h)) throw new Error('عنوان الخادم غير صالح.');
  if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error('منفذ الخادم غير صالح.');
  return { host: h, port: p, endpoint: h.includes(':') ? `[${h}]:${p}` : `${h}:${p}` };
}

function sanitizeWg(wg) {
  if (!wg || typeof wg !== 'object') throw new Error('بيانات WireGuard مفقودة.');
  const privateKey = String(wg.privateKey || '').trim();
  const publicKey = String(wg.publicKey || '').trim();
  const presharedKey = String(wg.presharedKey || '').trim();
  const address = String(wg.address || '').trim();
  const dns = String(wg.dns || '1.1.1.1').trim();
  const endpoint = String(wg.endpoint || '').trim();

  if (CTRL_RE.test(privateKey) || CTRL_RE.test(publicKey) || CTRL_RE.test(presharedKey) || CTRL_RE.test(address) || CTRL_RE.test(endpoint)) {
    throw new Error('محارف غير مسموح بها في إعدادات WireGuard.');
  }
  if (!WG_KEY_RE.test(privateKey) || !WG_KEY_RE.test(publicKey)) {
    throw new Error('مفتاح WireGuard غير صالح.');
  }
  if (presharedKey && !WG_KEY_RE.test(presharedKey)) {
    throw new Error('مفتاح PresharedKey غير صالح.');
  }
  if (!IPV4_CIDR_RE.test(address)) {
    throw new Error('عنوان Interface Address غير صالح.');
  }
  if (!ENDPOINT_RE.test(endpoint)) {
    throw new Error('عنوان الخادم Endpoint غير صالح.');
  }
  const { port } = parseEndpointHostPort(endpoint);
  if (port < 1 || port > 65535) throw new Error('منفذ Endpoint غير صالح.');

  const mtuNum = Number(wg.mtu);
  const kaNum = Number(wg.keepalive);
  return {
    privateKey,
    publicKey,
    presharedKey,
    address: address.includes('/') ? address : `${address}/32`,
    dns: IPV4_RE.test(dns) ? dns : '1.1.1.1',
    mtu: mtuNum >= 1000 && mtuNum <= 1420 ? Math.round(mtuNum) : 1280,
    endpoint,
    keepalive: kaNum >= 5 && kaNum <= 120 ? Math.round(kaNum) : 25
  };
}

function parseWireGuardConf(rawText, fallbackName = 'WireGuard') {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  let section = '';
  let serverHint = '';
  const iface = {};
  const peer = {};
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = /^#\s*([A-Z]{2}-[A-Z0-9#\-]+)/i.exec(line);
      if (m && !serverHint) serverHint = m[1];
      continue;
    }
    const sm = /^\[([^\]]+)\]$/.exec(line);
    if (sm) { section = sm[1].toLowerCase(); continue; }
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const k = line.slice(0, eq).trim().toLowerCase();
    const v = line.slice(eq + 1).trim();
    if (section === 'interface') iface[k] = v;
    else if (section === 'peer') peer[k] = v;
  }
  if (!iface.privatekey || !iface.address || !peer.publickey || !peer.endpoint) {
    throw new Error('ملف WireGuard غير صالح (تنقصه مفاتيح أو عنوان الخادم).');
  }
  const baseName = cleanText(String(fallbackName || '').replace(/\.conf$/i, ''), 64);
  const code = detectCountryCode(`${serverHint} ${baseName} ${peer.endpoint}`, 'WG');
  const countryAr = getCountryAr(code);
  const label = code === 'WARP'
    ? 'Cloudflare WARP (مجاني)'
    : COUNTRIES[code]
      ? `${countryAr}${serverHint ? ' · ' + serverHint : (baseName ? ' · ' + baseName.replace(/^wg-/i, '') : '')}`
      : (serverHint || baseName || 'WireGuard');

  const ipv4Addr = iface.address.split(',').map(x => x.trim()).find(x => IPV4_CIDR_RE.test(x)) || iface.address.split(',')[0].trim();
  const ipv4Dns = String(iface.dns || '').split(',').map(x => x.trim()).find(x => IPV4_RE.test(x)) || '1.1.1.1';

  const wg = sanitizeWg({
    privateKey: iface.privatekey,
    address: ipv4Addr,
    dns: ipv4Dns,
    mtu: iface.mtu,
    publicKey: peer.publickey,
    presharedKey: peer.presharedkey || '',
    endpoint: peer.endpoint,
    keepalive: peer.persistentkeepalive
  });

  const kind = code === 'WARP'
    ? 'warp'
    : /proton|FREE#/i.test(text + ' ' + baseName) ? 'proton' : 'wg';

  return {
    id: crypto.randomBytes(6).toString('hex'),
    name: cleanText(label, 64),
    code,
    countryAr,
    protocol: 'wireguard',
    kind,
    endpoint: wg.endpoint,
    favorite: false,
    createdAt: Date.now(),
    wg
  };
}

function decodeBase64Flexible(str) {
  const cleaned = String(str || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad = cleaned.length % 4 === 0 ? '' : '='.repeat(4 - (cleaned.length % 4));
  return Buffer.from(cleaned + pad, 'base64').toString('utf8');
}

function safeDecodeURIComponent(str) {
  try { return decodeURIComponent(String(str || '')); } catch { return String(str || ''); }
}

function buildTransport(type, params) {
  const t = String(type || 'tcp').toLowerCase();
  const pathVal = cleanText(params.path || '/', 256) || '/';
  const hostVal = cleanText(params.host || '', 253);
  const serviceName = cleanText(params.serviceName || params.path || '', 128);

  if (t === 'ws' || t === 'websocket') {
    const tr = { type: 'ws', path: pathVal };
    if (hostVal) tr.headers = { Host: hostVal };
    return tr;
  }
  if (t === 'grpc') {
    return { type: 'grpc', service_name: serviceName };
  }
  if (t === 'httpupgrade') {
    const tr = { type: 'httpupgrade', path: pathVal };
    if (hostVal) tr.host = hostVal;
    return tr;
  }
  if (t === 'h2' || t === 'http') {
    const tr = { type: 'http', path: pathVal };
    if (hostVal) tr.host = hostVal.split(',').map(s => cleanText(s, 253)).filter(Boolean);
    return tr;
  }
  return null;
}

function buildTls(security, params, fallbackSni) {
  const sec = String(security || '').toLowerCase();
  if (!sec || sec === 'none') return null;
  const sni = cleanText(params.sni || params.peer || params.host || fallbackSni, 253);
  const fp = cleanText(params.fp || 'chrome', 32);
  const alpnRaw = cleanText(params.alpn || '', 128);
  const alpn = alpnRaw ? alpnRaw.split(',').map(s => s.trim()).filter(Boolean) : undefined;
  const insecure = params.allowInsecure === '1' || params.allowInsecure === 'true' || params.insecure === '1';

  const tls = {
    enabled: true,
    server_name: sni || fallbackSni,
    insecure: !!insecure
  };
  if (alpn && alpn.length) tls.alpn = alpn;
  if (fp) tls.utls = { enabled: true, fingerprint: fp };

  if (sec === 'reality') {
    const pbk = cleanText(params.pbk || '', 128);
    const sid = cleanText(params.sid || '', 64);
    if (!pbk) throw new Error('رابط VLESS Reality ينقصه معامل pbk.');
    tls.reality = {
      enabled: true,
      public_key: pbk,
      short_id: sid
    };
  }
  return tls;
}

function parseVlessUri(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('رابط VLESS غير صالح.'); }
  const uuid = cleanText(safeDecodeURIComponent(u.username), 128);
  if (!uuid || uuid.length < 8) throw new Error('معرّف UUID في رابط VLESS غير صالح.');
  const { host, port, endpoint } = validateHostPort(u.hostname, u.port || 443);
  const params = Object.fromEntries(u.searchParams.entries());
  const security = (params.security || 'none').toLowerCase();
  const type = (params.type || 'tcp').toLowerCase();
  const flow = cleanText(params.flow || '', 64);
  const remark = cleanText(safeDecodeURIComponent((u.hash || '').replace(/^#/, '')), 64);

  const outbound = {
    type: 'vless',
    tag: 'proxy',
    server: host,
    server_port: port,
    uuid
  };
  if (flow) outbound.flow = flow;
  const tls = buildTls(security, params, host);
  if (tls) outbound.tls = tls;
  const transport = buildTransport(type, params);
  if (transport) outbound.transport = transport;

  const code = detectCountryCode(`${remark} ${host}`, 'VLESS');
  const countryAr = getCountryAr(code);
  const name = remark || `VLESS · ${host}`;

  return {
    id: crypto.randomBytes(6).toString('hex'),
    name: cleanText(name, 64),
    code,
    countryAr,
    protocol: 'vless',
    kind: 'vless',
    endpoint,
    favorite: false,
    createdAt: Date.now(),
    proxy: outbound
  };
}

function parseTrojanUri(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('رابط Trojan غير صالح.'); }
  const password = cleanText(safeDecodeURIComponent(u.username), 256);
  if (!password) throw new Error('كلمة مرور Trojan مفقودة.');
  const { host, port, endpoint } = validateHostPort(u.hostname, u.port || 443);
  const params = Object.fromEntries(u.searchParams.entries());
  const security = (params.security || 'tls').toLowerCase();
  const type = (params.type || 'tcp').toLowerCase();
  const remark = cleanText(safeDecodeURIComponent((u.hash || '').replace(/^#/, '')), 64);

  const outbound = {
    type: 'trojan',
    tag: 'proxy',
    server: host,
    server_port: port,
    password
  };
  const tls = buildTls(security, params, host);
  if (tls) outbound.tls = tls;
  const transport = buildTransport(type, params);
  if (transport) outbound.transport = transport;

  const code = detectCountryCode(`${remark} ${host}`, 'TROJAN');
  const countryAr = getCountryAr(code);
  const name = remark || `Trojan · ${host}`;

  return {
    id: crypto.randomBytes(6).toString('hex'),
    name: cleanText(name, 64),
    code,
    countryAr,
    protocol: 'trojan',
    kind: 'trojan',
    endpoint,
    favorite: false,
    createdAt: Date.now(),
    proxy: outbound
  };
}

const VALID_SS_METHODS = new Set([
  '2022-blake3-aes-128-gcm',
  '2022-blake3-aes-256-gcm',
  '2022-blake3-chacha20-poly1305',
  'none',
  'aes-128-gcm',
  'aes-192-gcm',
  'aes-256-gcm',
  'chacha20-ietf-poly1305',
  'xchacha20-ietf-poly1305',
  'aes-128-ctr',
  'aes-192-ctr',
  'aes-256-ctr',
  'aes-128-cfb',
  'aes-192-cfb',
  'aes-256-cfb',
  'chacha20-ietf'
]);

function parseShadowsocksUri(raw) {
  const withoutScheme = raw.slice('ss://'.length);
  const hashIdx = withoutScheme.indexOf('#');
  const remark = hashIdx >= 0 ? cleanText(safeDecodeURIComponent(withoutScheme.slice(hashIdx + 1)), 64) : '';
  const mainPart = (hashIdx >= 0 ? withoutScheme.slice(0, hashIdx) : withoutScheme).split('?')[0];

  let method = '';
  let password = '';
  let host = '';
  let port = 0;

  if (mainPart.includes('@')) {
    const atIdx = mainPart.lastIndexOf('@');
    const userInfoRaw = mainPart.slice(0, atIdx);
    const hostPortRaw = mainPart.slice(atIdx + 1);
    let userInfo = safeDecodeURIComponent(userInfoRaw);
    if (!userInfo.includes(':')) {
      userInfo = decodeBase64Flexible(userInfoRaw);
    }
    const colon = userInfo.indexOf(':');
    if (colon < 1) throw new Error('بيانات تشفير Shadowsocks غير صالحة.');
    method = cleanText(userInfo.slice(0, colon), 64).toLowerCase();
    password = cleanText(userInfo.slice(colon + 1), 256);
    const hp = parseEndpointHostPort(hostPortRaw);
    host = hp.host;
    port = hp.port;
  } else {
    const decoded = decodeBase64Flexible(mainPart);
    const atIdx = decoded.lastIndexOf('@');
    if (atIdx < 1) throw new Error('رابط Shadowsocks غير صالح.');
    const userInfo = decoded.slice(0, atIdx);
    const hostPortRaw = decoded.slice(atIdx + 1);
    const colon = userInfo.indexOf(':');
    if (colon < 1) throw new Error('بيانات تشفير Shadowsocks غير صالحة.');
    method = cleanText(userInfo.slice(0, colon), 64).toLowerCase();
    password = cleanText(userInfo.slice(colon + 1), 256);
    const hp = parseEndpointHostPort(hostPortRaw);
    host = hp.host;
    port = hp.port;
  }

  if (!VALID_SS_METHODS.has(method)) throw new Error(`طريقة تشفير Shadowsocks غير مدعومة: ${method}`);
  if (!password) throw new Error('كلمة مرور Shadowsocks مفقودة.');
  const validated = validateHostPort(host, port);

  const outbound = {
    type: 'shadowsocks',
    tag: 'proxy',
    server: validated.host,
    server_port: validated.port,
    method,
    password
  };

  const code = detectCountryCode(`${remark} ${validated.host}`, 'SS');
  const countryAr = getCountryAr(code);
  const name = remark || `Shadowsocks · ${validated.host}`;

  return {
    id: crypto.randomBytes(6).toString('hex'),
    name: cleanText(name, 64),
    code,
    countryAr,
    protocol: 'shadowsocks',
    kind: 'ss',
    endpoint: validated.endpoint,
    favorite: false,
    createdAt: Date.now(),
    proxy: outbound
  };
}

function parseVmessUri(raw) {
  const b64 = raw.slice('vmess://'.length).trim();
  let json;
  try {
    json = JSON.parse(decodeBase64Flexible(b64));
  } catch {
    throw new Error('رابط VMess غير صالح (Base64/JSON).');
  }
  const uuid = cleanText(json.id, 128);
  if (!uuid || uuid.length < 8) throw new Error('معرّف UUID في رابط VMess غير صالح.');
  const { host, port, endpoint } = validateHostPort(json.add, Number(json.port));
  const security = cleanText(json.scy || 'auto', 32) || 'auto';
  const alterId = Math.max(0, Math.min(64, Number(json.aid) || 0));
  const netType = String(json.net || 'tcp').toLowerCase();
  const remark = cleanText(json.ps || '', 64);

  const outbound = {
    type: 'vmess',
    tag: 'proxy',
    server: host,
    server_port: port,
    uuid,
    security,
    alter_id: alterId
  };

  if (String(json.tls || '').toLowerCase() === 'tls') {
    const tls = buildTls('tls', {
      sni: json.sni || json.host || host,
      alpn: json.alpn || '',
      fp: json.fp || 'chrome'
    }, host);
    if (tls) outbound.tls = tls;
  }

  const transport = buildTransport(netType, {
    path: json.path || '/',
    host: json.host || '',
    serviceName: json.path || ''
  });
  if (transport) outbound.transport = transport;

  const code = detectCountryCode(`${remark} ${host}`, 'VMESS');
  const countryAr = getCountryAr(code);
  const name = remark || `VMess · ${host}`;

  return {
    id: crypto.randomBytes(6).toString('hex'),
    name: cleanText(name, 64),
    code,
    countryAr,
    protocol: 'vmess',
    kind: 'vmess',
    endpoint,
    favorite: false,
    createdAt: Date.now(),
    proxy: outbound
  };
}

function parseProxyUri(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line) throw new Error('الرابط فارغ.');
  if (/^vless:\/\//i.test(line)) return parseVlessUri(line);
  if (/^trojan:\/\//i.test(line)) return parseTrojanUri(line);
  if (/^ss:\/\//i.test(line)) return parseShadowsocksUri(line);
  if (/^vmess:\/\//i.test(line)) return parseVmessUri(line);
  throw new Error('البروتوكول غير مدعوم. المدعوم: vless://, trojan://, ss://, vmess://');
}

function parseProxyUriList(rawText) {
  let text = String(rawText || '').trim();
  // Support base64 subscription bundles pasted directly
  if (text && !/^(vless|trojan|ss|vmess):\/\//im.test(text) && /^[A-Za-z0-9+/=\s\-_]+$/.test(text)) {
    try {
      const decoded = decodeBase64Flexible(text.replace(/\s+/g, ''));
      if (/^(vless|trojan|ss|vmess):\/\//im.test(decoded)) text = decoded;
    } catch {}
  }
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const profiles = [];
  const errors = [];
  for (const line of lines) {
    try {
      profiles.push(parseProxyUri(line));
    } catch (e) {
      errors.push(e.message || 'رابط غير صالح');
    }
  }
  return { profiles, errors };
}

function buildWireproxyConf(rawWg, socksPort, httpPort, lowMtu = true) {
  const wg = sanitizeWg(rawWg);
  const mtu = lowMtu ? Math.min(wg.mtu, 1280) : Math.max(wg.mtu, 1380);
  const lines = [
    '[Interface]',
    `PrivateKey = ${wg.privateKey}`,
    `Address = ${wg.address}`,
    `DNS = ${wg.dns}`,
    `MTU = ${mtu}`,
    '',
    '[Peer]',
    `PublicKey = ${wg.publicKey}`,
    ...(wg.presharedKey ? [`PresharedKey = ${wg.presharedKey}`] : []),
    `AllowedIPs = 0.0.0.0/0`,
    `Endpoint = ${wg.endpoint}`,
    `PersistentKeepalive = ${wg.keepalive}`,
    '',
    '[Socks5]',
    `BindAddress = 127.0.0.1:${Number(socksPort)}`,
    '',
    '[http]',
    `BindAddress = 127.0.0.1:${Number(httpPort)}`,
    ''
  ];
  return lines.join('\n');
}

// Build a validated sing-box v1.12+ config (supports VLESS/Trojan/SS/VMess AND WireGuard, DoH, SOCKS5+HTTP, and optional Admin TUN split-tunnel!)
function buildSingBoxConfig({ profile, socksPort, httpPort, dohEnabled = true, lowMtu = true, tunMode = false, routingMode = 'per_app', processNames = [] }) {
  const inbounds = [
    {
      type: 'socks',
      tag: 'socks-in',
      listen: '127.0.0.1',
      listen_port: Number(socksPort)
    },
    {
      type: 'http',
      tag: 'http-in',
      listen: '127.0.0.1',
      listen_port: Number(httpPort)
    }
  ];

  if (tunMode) {
    inbounds.push({
      type: 'tun',
      tag: 'tun-in',
      interface_name: 'DeraaVPN',
      address: ['172.19.0.1/30'],
      mtu: lowMtu ? 1280 : 1420,
      auto_route: true,
      strict_route: true,
      stack: 'gvisor'
    });
  }

  let proxyOutbound;
  let endpoints;
  const serverHost = parseEndpointHostPort(profile.endpoint).host;

  if (profile.protocol === 'wireguard' && profile.wg) {
    const wg = sanitizeWg(profile.wg);
    const { host, port } = parseEndpointHostPort(wg.endpoint);
    // sing-box 1.11+ WireGuard endpoint format
    endpoints = [
      {
        type: 'wireguard',
        tag: 'proxy',
        mtu: lowMtu ? Math.min(wg.mtu, 1280) : Math.max(wg.mtu, 1380),
        address: [wg.address],
        private_key: wg.privateKey,
        peers: [
          {
            address: host,
            port,
            public_key: wg.publicKey,
            ...(wg.presharedKey ? { pre_shared_key: wg.presharedKey } : {}),
            allowed_ips: ['0.0.0.0/0'],
            persistent_keepalive_interval: wg.keepalive
          }
        ]
      }
    ];
  } else if (profile.proxy) {
    proxyOutbound = { ...profile.proxy, tag: 'proxy' };
  } else {
    throw new Error('إعدادات البروكسي غير مكتملة.');
  }

  const outbounds = [];
  if (proxyOutbound) outbounds.push(proxyOutbound);
  outbounds.push({ type: 'direct', tag: 'direct' });

  const wgDns = (profile.protocol === 'wireguard' && profile.wg && IPV4_RE.test(profile.wg.dns)) ? profile.wg.dns : '1.1.1.1';
  const useDoHRemote = dohEnabled && profile.protocol !== 'wireguard';
  const dnsServers = useDoHRemote
    ? [
        { type: 'https', tag: 'remote-dns', server: '1.1.1.1', server_port: 443, path: '/dns-query', detour: 'proxy' },
        { type: 'udp', tag: 'local-dns', server: '1.1.1.1', server_port: 53 }
      ]
    : [
        { type: 'udp', tag: 'remote-dns', server: wgDns, server_port: 53, detour: 'proxy' },
        { type: 'udp', tag: 'local-dns', server: '1.1.1.1', server_port: 53 }
      ];

  const cleanProcs = [...new Set((processNames || []).map(p => cleanText(p, 128)).filter(Boolean))];
  const rules = [
    { action: 'sniff' },
    { protocol: 'dns', action: 'hijack-dns' },
    { ip_is_private: true, outbound: 'direct' }
  ];

  // Local SOCKS/HTTP inbounds ALWAYS go through proxy
  rules.push({ inbound: ['socks-in', 'http-in'], outbound: 'proxy' });

  let routeFinal = 'proxy';
  const dnsRules = [];
  if (serverHost && !IPV4_RE.test(serverHost)) {
    dnsRules.push({ domain: [serverHost], server: 'local-dns' });
  }
  let dnsFinal = 'remote-dns';

  if (tunMode) {
    // Prevent self-loop for VPN binaries and own Electron app
    rules.push({ process_name: ['sing-box.exe', 'wireproxy.exe', 'deraa-vpn.exe', 'electron.exe'], outbound: 'direct' });
    dnsRules.push({ process_name: ['sing-box.exe', 'wireproxy.exe', 'deraa-vpn.exe', 'electron.exe'], server: 'local-dns' });
    if (routingMode === 'per_app') {
      if (cleanProcs.length > 0) {
        rules.push({ inbound: ['tun-in'], process_name: cleanProcs, outbound: 'proxy' });
        dnsRules.push({ process_name: cleanProcs, server: 'remote-dns' });
      }
      routeFinal = 'direct';
      dnsFinal = 'local-dns';
    } else if (routingMode === 'exclude') {
      if (cleanProcs.length > 0) {
        rules.push({ inbound: ['tun-in'], process_name: cleanProcs, outbound: 'direct' });
        dnsRules.push({ process_name: cleanProcs, server: 'local-dns' });
      }
      routeFinal = 'proxy';
      dnsFinal = 'remote-dns';
    } else {
      routeFinal = 'proxy';
      dnsFinal = 'remote-dns';
    }
  }

  const config = {
    log: { level: 'warn', timestamp: true },
    dns: {
      servers: dnsServers,
      rules: dnsRules,
      final: dnsFinal,
      strategy: 'ipv4_only'
    },
    inbounds,
    outbounds,
    route: {
      rules,
      final: routeFinal,
      auto_detect_interface: true,
      default_domain_resolver: 'local-dns'
    }
  };
  if (endpoints) config.endpoints = endpoints;

  return config;
}

module.exports = {
  COUNTRIES,
  HOST_SAFE_RE,
  IPV4_RE,
  IPV4_CIDR_RE,
  cleanText,
  getCountryAr,
  detectCountryCode,
  parseEndpointHostPort,
  sanitizeWg,
  parseWireGuardConf,
  parseProxyUri,
  parseProxyUriList,
  buildWireproxyConf,
  buildSingBoxConfig
};
