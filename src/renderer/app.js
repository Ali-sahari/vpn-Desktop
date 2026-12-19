'use strict';

(function () {
  const api = window.vpnApi || null;

  // ═══ ARABIC COUNTRY NAMES ═══
  const COUNTRY_AR = {
    US: 'الولايات المتحدة', NL: 'هولندا', JP: 'اليابان', DE: 'ألمانيا',
    GB: 'المملكة المتحدة', UK: 'المملكة المتحدة', FR: 'فرنسا', CH: 'سويسرا',
    SE: 'السويد', CA: 'كندا', SG: 'سنغافورة', AU: 'أستراليا',
    PL: 'بولندا', RO: 'رومانيا', NO: 'النرويج', FI: 'فنلندا',
    IT: 'إيطاليا', ES: 'إسبانيا', AT: 'النمسا', BE: 'بلجيكا',
    CZ: 'التشيك', DK: 'الدنمارك', IE: 'أيرلندا', LU: 'لوكسمبورغ',
    PT: 'البرتغال', TR: 'تركيا', AE: 'الإمارات', SA: 'السعودية',
    QA: 'قطر', KW: 'الكويت', BH: 'البحرين', OM: 'عُمان',
    JO: 'الأردن', EG: 'مصر', LB: 'لبنان', SY: 'سوريا',
    IQ: 'العراق', KR: 'كوريا الجنوبية', HK: 'هونغ كونغ', TW: 'تايوان',
    IN: 'الهند', BR: 'البرازيل', MX: 'المكسيك', ZA: 'جنوب أفريقيا',
    UA: 'أوكرانيا', GR: 'اليونان', BG: 'بلغاريا', HU: 'المجر',
    IS: 'آيسلندا', NZ: 'نيوزيلندا', RU: 'روسيا', CF: 'Cloudflare WARP',
    WARP: 'Cloudflare WARP', ZZ: 'دولة أخرى'
  };

  // ═══ 50+ CRISP INLINE SVG COUNTRY FLAGS (NO BROKEN WINDOWS EMOJI!) ═══
  function hStripes(colors) {
    const h = 21 / colors.length;
    return colors.map((c, i) => `<rect y="${(i * h).toFixed(2)}" width="30" height="${(h + 0.2).toFixed(2)}" fill="${c}"/>`).join('');
  }
  function vStripes(colors) {
    const w = 30 / colors.length;
    return colors.map((c, i) => `<rect x="${(i * w).toFixed(2)}" width="${(w + 0.2).toFixed(2)}" height="21" fill="${c}"/>`).join('');
  }
  function nordic(bg, cross, inner) {
    return `<rect width="30" height="21" fill="${bg}"/>` +
      `<rect x="8" width="4.4" height="21" fill="${cross}"/>` +
      `<rect y="8.3" width="30" height="4.4" fill="${cross}"/>` +
      (inner ? `<rect x="9.1" width="2.2" height="21" fill="${inner}"/><rect y="9.4" width="30" height="2.2" fill="${inner}"/>` : '');
  }

  function getFlagSvg(rawCode) {
    const code = String(rawCode || '').toUpperCase().trim();
    const C = {
      NL: hStripes(['#AE1C28', '#FFFFFF', '#21468B']),
      DE: hStripes(['#111827', '#DD0000', '#FFCE00']),
      FR: vStripes(['#002395', '#FFFFFF', '#ED2939']),
      IT: vStripes(['#009246', '#FFFFFF', '#CE2B37']),
      BE: vStripes(['#111827', '#FDDA24', '#EF3340']),
      IE: vStripes(['#169B62', '#FFFFFF', '#FF883E']),
      RO: vStripes(['#002B7F', '#FCD116', '#CE1126']),
      AT: hStripes(['#ED2939', '#FFFFFF', '#ED2939']),
      PL: hStripes(['#FFFFFF', '#DC143C']),
      UA: hStripes(['#0057B7', '#FFD700']),
      LU: hStripes(['#ED2939', '#FFFFFF', '#00A1DE']),
      BG: hStripes(['#FFFFFF', '#00966E', '#D62612']),
      HU: hStripes(['#CD2A3E', '#FFFFFF', '#436F4D']),
      RU: hStripes(['#FFFFFF', '#0039A6', '#D52B1E']),
      ES: '<rect width="30" height="21" fill="#AA151B"/><rect y="5" width="30" height="11" fill="#F1BF00"/><rect x="7" y="8" width="3.5" height="5" rx="0.6" fill="#AA151B"/>',
      JP: '<rect width="30" height="21" fill="#FFFFFF"/><circle cx="15" cy="10.5" r="5.5" fill="#BC002D"/>',
      CH: '<rect width="30" height="21" fill="#D52B1E"/><rect x="12.6" y="4.5" width="4.8" height="12" fill="#FFFFFF"/><rect x="9" y="8.1" width="12" height="4.8" fill="#FFFFFF"/>',
      SE: nordic('#006AA7', '#FECC02'),
      NO: nordic('#BA0C2F', '#FFFFFF', '#00205B'),
      FI: nordic('#FFFFFF', '#003580'),
      DK: nordic('#C8102E', '#FFFFFF'),
      IS: nordic('#02529C', '#FFFFFF', '#DC1E35'),
      US: '<rect width="30" height="21" fill="#FFFFFF"/>' +
          [0, 3.2, 6.4, 9.6, 12.8, 16, 19.2].map(y => `<rect y="${y}" width="30" height="1.7" fill="#B22234"/>`).join('') +
          '<rect width="13.5" height="11.3" fill="#3C3B6E"/>' +
          '<circle cx="3" cy="2.8" r="0.8" fill="#FFF"/><circle cx="6.8" cy="2.8" r="0.8" fill="#FFF"/><circle cx="10.5" cy="2.8" r="0.8" fill="#FFF"/>' +
          '<circle cx="4.9" cy="5.6" r="0.8" fill="#FFF"/><circle cx="8.6" cy="5.6" r="0.8" fill="#FFF"/>' +
          '<circle cx="3" cy="8.5" r="0.8" fill="#FFF"/><circle cx="6.8" cy="8.5" r="0.8" fill="#FFF"/><circle cx="10.5" cy="8.5" r="0.8" fill="#FFF"/>',
      GB: '<rect width="30" height="21" fill="#012169"/>' +
          '<path d="M0 0 L30 21 M30 0 L0 21" stroke="#FFF" stroke-width="4"/>' +
          '<path d="M0 0 L30 21 M30 0 L0 21" stroke="#C8102E" stroke-width="1.8"/>' +
          '<path d="M15 0 V21 M0 10.5 H30" stroke="#FFF" stroke-width="6"/>' +
          '<path d="M15 0 V21 M0 10.5 H30" stroke="#C8102E" stroke-width="3.2"/>',
      CA: '<rect width="30" height="21" fill="#FFFFFF"/><rect width="7.5" height="21" fill="#D80621"/><rect x="22.5" width="7.5" height="21" fill="#D80621"/><path d="M15 5 L16.4 9 L19.5 8.5 L17.4 11.4 L18.7 13.4 L15.8 13 L15.6 16.2 H14.4 L14.2 13 L11.3 13.4 L12.6 11.4 L10.5 8.5 L13.6 9 Z" fill="#D80621"/>',
      SG: '<rect width="30" height="10.5" fill="#EF3340"/><rect y="10.5" width="30" height="10.5" fill="#FFFFFF"/><circle cx="7" cy="5.3" r="3.2" fill="#FFFFFF"/><circle cx="8.2" cy="5.3" r="2.8" fill="#EF3340"/><circle cx="10.2" cy="5.3" r="0.7" fill="#FFFFFF"/><circle cx="11.8" cy="4.2" r="0.7" fill="#FFFFFF"/><circle cx="11.8" cy="6.4" r="0.7" fill="#FFFFFF"/>',
      AU: '<rect width="30" height="21" fill="#00008B"/><rect width="13" height="9" fill="#012169"/><path d="M0 0 L13 9 M13 0 L0 9" stroke="#FFF" stroke-width="1.6"/><path d="M6.5 0 V9 M0 4.5 H13" stroke="#FFF" stroke-width="2.6"/><path d="M6.5 0 V9 M0 4.5 H13" stroke="#C8102E" stroke-width="1.4"/><circle cx="22" cy="6" r="1.1" fill="#FFF"/><circle cx="25" cy="10" r="1.1" fill="#FFF"/><circle cx="21" cy="14" r="1.3" fill="#FFF"/><circle cx="6.5" cy="15" r="1.8" fill="#FFF"/>',
      NZ: '<rect width="30" height="21" fill="#00247D"/><rect width="13" height="9" fill="#012169"/><path d="M6.5 0 V9 M0 4.5 H13" stroke="#FFF" stroke-width="2.5"/><path d="M6.5 0 V9 M0 4.5 H13" stroke="#CC142B" stroke-width="1.3"/><circle cx="22" cy="5.5" r="1.2" fill="#CC142B" stroke="#FFF" stroke-width="0.4"/><circle cx="25.2" cy="9.5" r="1.1" fill="#CC142B" stroke="#FFF" stroke-width="0.4"/><circle cx="22" cy="15" r="1.3" fill="#CC142B" stroke="#FFF" stroke-width="0.4"/>',
      CZ: '<rect width="30" height="10.5" fill="#FFFFFF"/><rect y="10.5" width="30" height="10.5" fill="#D7141A"/><polygon points="0,0 14,10.5 0,21" fill="#11457E"/>',
      PT: '<rect width="11.5" height="21" fill="#006600"/><rect x="11.5" width="18.5" height="21" fill="#FF0000"/><circle cx="11.5" cy="10.5" r="3.6" fill="#FFCC00" stroke="#006600" stroke-width="0.6"/>',
      TR: '<rect width="30" height="21" fill="#E30A17"/><circle cx="12.5" cy="10.5" r="4.8" fill="#FFFFFF"/><circle cx="14" cy="10.5" r="3.8" fill="#E30A17"/><polygon points="18.2,10.5 21,9.5 19.3,12 19.3,9 21,11.5" fill="#FFFFFF"/>',
      AE: '<rect x="7.5" y="0" width="22.5" height="7" fill="#00732F"/><rect x="7.5" y="7" width="22.5" height="7" fill="#FFFFFF"/><rect x="7.5" y="14" width="22.5" height="7" fill="#111827"/><rect width="7.5" height="21" fill="#FF0000"/>',
      SA: '<rect width="30" height="21" fill="#006C35"/><rect x="7" y="7" width="16" height="3.2" rx="1.2" fill="#FFFFFF"/><rect x="8.5" y="13.2" width="13" height="1.5" rx="0.7" fill="#FFFFFF"/>',
      QA: '<rect width="30" height="21" fill="#8D1B3D"/><polygon points="0,0 9,0 11,1.75 9,3.5 11,5.25 9,7 11,8.75 9,10.5 11,12.25 9,14 11,15.75 9,17.5 11,19.25 9,21 0,21" fill="#FFFFFF"/>',
      KW: '<rect y="0" width="30" height="7" fill="#007A3D"/><rect y="7" width="30" height="7" fill="#FFFFFF"/><rect y="14" width="30" height="7" fill="#CE1126"/><polygon points="0,0 8.5,6.5 8.5,14.5 0,21" fill="#111827"/>',
      BH: '<rect width="30" height="21" fill="#CE1126"/><polygon points="0,0 8.5,0 11.5,2.1 8.5,4.2 11.5,6.3 8.5,8.4 11.5,10.5 8.5,12.6 11.5,14.7 8.5,16.8 11.5,18.9 8.5,21 0,21" fill="#FFFFFF"/>',
      OM: '<rect y="0" width="30" height="7" fill="#FFFFFF"/><rect y="7" width="30" height="7" fill="#DB161B"/><rect y="14" width="30" height="7" fill="#008000"/><rect width="8.5" height="21" fill="#DB161B"/>',
      JO: '<rect y="0" width="30" height="7" fill="#111827"/><rect y="7" width="30" height="7" fill="#FFFFFF"/><rect y="14" width="30" height="7" fill="#007A3D"/><polygon points="0,0 13,10.5 0,21" fill="#CE1126"/><circle cx="4.3" cy="10.5" r="1.3" fill="#FFFFFF"/>',
      EG: '<rect y="0" width="30" height="7" fill="#CE1126"/><rect y="7" width="30" height="7" fill="#FFFFFF"/><rect y="14" width="30" height="7" fill="#111827"/><circle cx="15" cy="10.5" r="2" fill="#C09300"/>',
      LB: '<rect y="0" width="30" height="5.3" fill="#ED1C24"/><rect y="5.3" width="30" height="10.4" fill="#FFFFFF"/><rect y="15.7" width="30" height="5.3" fill="#ED1C24"/><polygon points="15,6.5 11.2,14 18.8,14" fill="#00A651"/>',
      SY: '<rect y="0" width="30" height="7" fill="#007A3D"/><rect y="7" width="30" height="7" fill="#FFFFFF"/><rect y="14" width="30" height="7" fill="#111827"/><circle cx="10.5" cy="10.5" r="1.4" fill="#CE1126"/><circle cx="15" cy="10.5" r="1.4" fill="#CE1126"/><circle cx="19.5" cy="10.5" r="1.4" fill="#CE1126"/>',
      IQ: '<rect y="0" width="30" height="7" fill="#CE1126"/><rect y="7" width="30" height="7" fill="#FFFFFF"/><rect y="14" width="30" height="7" fill="#111827"/><rect x="10" y="9.4" width="10" height="2.2" rx="1" fill="#007A3D"/>',
      KR: '<rect width="30" height="21" fill="#FFFFFF"/><circle cx="15" cy="10.5" r="4.6" fill="#C60C30"/><path d="M10.4 10.5 A4.6 4.6 0 0 0 19.6 10.5 A2.3 2.3 0 0 1 15 10.5 A2.3 2.3 0 0 0 10.4 10.5 Z" fill="#003478"/>',
      HK: '<rect width="30" height="21" fill="#DE2910"/><circle cx="15" cy="10.5" r="4.2" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-dasharray="2.4 1.6"/>',
      TW: '<rect width="30" height="21" fill="#FE0000"/><rect width="15" height="10.5" fill="#000095"/><circle cx="7.5" cy="5.25" r="2.7" fill="#FFFFFF"/>',
      IN: '<rect y="0" width="30" height="7" fill="#FF9933"/><rect y="7" width="30" height="7" fill="#FFFFFF"/><rect y="14" width="30" height="7" fill="#138808"/><circle cx="15" cy="10.5" r="2.3" fill="none" stroke="#000080" stroke-width="1.1"/>',
      BR: '<rect width="30" height="21" fill="#009C3B"/><polygon points="15,2.4 27,10.5 15,18.6 3,10.5" fill="#FFDF00"/><circle cx="15" cy="10.5" r="3.9" fill="#002776"/>',
      MX: '<rect x="0" width="10" height="21" fill="#006847"/><rect x="10" width="10" height="21" fill="#FFFFFF"/><rect x="20" width="10" height="21" fill="#CE1126"/><circle cx="15" cy="10.5" r="2.2" fill="#8B5A2B"/>',
      ZA: '<rect y="0" width="30" height="7" fill="#DE3831"/><rect y="14" width="30" height="7" fill="#002395"/><polygon points="0,0 13,10.5 0,21" fill="#111827"/><path d="M0 2 L11 10.5 L0 19 M11 10.5 H30" fill="none" stroke="#007A4D" stroke-width="4.2"/>',
      GR: '<rect width="30" height="21" fill="#0D5EAF"/>' +
          [2.3, 7, 11.7, 16.4].map(y => `<rect y="${y}" width="30" height="2.3" fill="#FFFFFF"/>`).join('') +
          '<rect width="11.5" height="11.5" fill="#0D5EAF"/><rect x="4.6" width="2.3" height="11.5" fill="#FFFFFF"/><rect y="4.6" width="11.5" height="2.3" fill="#FFFFFF"/>',
      CF: '<rect width="30" height="21" fill="#F48120"/><path d="M8 14.5 H22 A3.4 3.4 0 0 0 21.3 8 A5 5 0 0 0 11.8 6.8 A3.8 3.8 0 0 0 8 14.5 Z" fill="#FFFFFF"/>',
      WARP: '<rect width="30" height="21" fill="#F48120"/><path d="M8 14.5 H22 A3.4 3.4 0 0 0 21.3 8 A5 5 0 0 0 11.8 6.8 A3.8 3.8 0 0 0 8 14.5 Z" fill="#FFFFFF"/>'
    };
    C.UK = C.GB;
    const body = C[code] ||
      '<rect width="30" height="21" fill="#0f2942"/><circle cx="15" cy="10.5" r="6.5" fill="none" stroke="#34d399" stroke-width="1.3"/><ellipse cx="15" cy="10.5" rx="3" ry="6.5" fill="none" stroke="#34d399" stroke-width="1.1"/><line x1="8.5" y1="10.5" x2="21.5" y2="10.5" stroke="#34d399" stroke-width="1.1"/>';
    return `<svg viewBox="0 0 30 21" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  }

  // ═══ LOCAL UI STATE ═══
  let appState = null;
  let lastStats = { connected: false, rxBps: 0, txBps: 0, totalRx: 0, totalTx: 0, uptimeMs: 0 };
  const rxHistory = new Array(60).fill(0);
  const txHistory = new Array(60).fill(0);
  const expandedCountries = new Set();
  const probingIds = new Set();

  let currentPage = 'dashboard';
  let serverFilter = 'all';
  let serverQuery = '';
  let appQuery = '';
  let appCatFilter = 'all';
  let timerUiMode = 'duration';
  let timerAction = 'disconnect';
  let confirmResolver = null;
  let onboardingDismissed = false;
  let onboardingManualOpen = false;
  let onboardingAutoShown = false;

  // ═══ DOM HELPERS ═══
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);

  function formatSpeed(bps) {
    const n = Number(bps) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB/s`;
    if (n >= 1024) return `${(n / 1024).toFixed(1)} KB/s`;
    return `${Math.round(n)} B/s`;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
    return `${Math.round(n)} B`;
  }

  function formatHms(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
    const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }

  function getCountryName(code, fallbackAr) {
    if (fallbackAr && String(fallbackAr).trim()) return fallbackAr;
    const c = String(code || '').toUpperCase().trim();
    return COUNTRY_AR[c] || c || 'سيرفرات أخرى';
  }

  function protocolLabel(p) {
    const kind = String(p?.kind || '').toLowerCase();
    const proto = String(p?.protocol || '').toLowerCase();
    if (kind === 'warp') return 'WARP';
    if (kind === 'proton') return 'Proton WG';
    if (proto === 'vless') return 'VLESS';
    if (proto === 'trojan') return 'Trojan';
    if (proto === 'shadowsocks' || kind === 'ss') return 'Shadowsocks';
    if (proto === 'vmess') return 'VMess';
    return 'WireGuard';
  }

  // ═══ TOASTS & MODAL ═══
  function showToast(message, type = 'info') {
    const stack = $('toastStack');
    if (!stack || !message) return;
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : type === 'warn' ? 'warn' : ''}`;
    el.textContent = String(message);
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(-14px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3600);
  }

  function openConfirm(title, body, confirmText = 'تأكيد', danger = true) {
    return new Promise((resolve) => {
      confirmResolver = resolve;
      $('modalTitle').textContent = title;
      $('modalBody').textContent = body;
      const btn = $('btnModalConfirm');
      btn.textContent = confirmText;
      btn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
      $('confirmModal').classList.add('open');
    });
  }

  function closeConfirm(result) {
    $('confirmModal').classList.remove('open');
    if (confirmResolver) {
      const fn = confirmResolver;
      confirmResolver = null;
      fn(result);
    }
  }

  // ═══ THEME HANDLING ═══
  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    $('icoThemeMoon').style.display = t === 'dark' ? 'block' : 'none';
    $('icoThemeSun').style.display = t === 'light' ? 'block' : 'none';
    try { localStorage.setItem('deraa_theme', t); } catch (_) {}
    drawSparkline();
  }

  // ═══ NAVIGATION ═══
  function switchPage(pageId) {
    currentPage = pageId;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.page === pageId);
    });
    document.querySelectorAll('.page').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `page-${pageId}`);
    });
    if (pageId === 'dashboard') {
      requestAnimationFrame(drawSparkline);
    }
  }

  // ═══ SPARKLINE CANVAS ═══
  function drawSparkline() {
    const canvas = $('speedCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = window.devicePixelRatio || 1;
    const w = Math.floor(rect.width * dpr);
    const h = Math.floor(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cw = rect.width;
    const ch = rect.height;
    ctx.clearRect(0, 0, cw, ch);

    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    // Subtle horizontal grid lines
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.07)' : 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = Math.round((ch / 4) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
      ctx.stroke();
    }

    const maxVal = Math.max(10240, ...rxHistory, ...txHistory) * 1.18;
    const padTop = 8;
    const padBot = 6;
    const usableH = ch - padTop - padBot;

    function drawSeries(data, strokeColor, fillTop, fillBot) {
      const len = data.length;
      const stepX = cw / (len - 1);
      const pts = data.map((v, i) => ({
        x: i * stepX,
        y: ch - padBot - (Math.min(v, maxVal) / maxVal) * usableH
      }));

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        const mx = (pts[i - 1].x + pts[i].x) / 2;
        const my = (pts[i - 1].y + pts[i].y) / 2;
        ctx.quadraticCurveTo(pts[i - 1].x, pts[i - 1].y, mx, my);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      if (fillTop) {
        ctx.lineTo(cw, ch);
        ctx.lineTo(0, ch);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, ch);
        grad.addColorStop(0, fillTop);
        grad.addColorStop(1, fillBot);
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    drawSeries(txHistory, isLight ? '#0284c7' : '#38bdf8', null, null);
    drawSeries(
      rxHistory,
      isLight ? '#059669' : '#34d399',
      isLight ? 'rgba(5, 150, 105, 0.22)' : 'rgba(16, 185, 129, 0.28)',
      'rgba(16, 185, 129, 0.0)'
    );
  }

  // ═══ RENDER ALL ═══
  function renderState(s) {
    if (!s) return;
    appState = s;

    if (s.settings && s.settings.theme) {
      const cur = document.documentElement.getAttribute('data-theme');
      if (cur !== s.settings.theme) applyTheme(s.settings.theme);
    }

    renderChrome(s);
    renderDashboard(s);
    renderServers(s);
    renderApps(s);
    renderTimerSection(s);
    renderSettings(s);
    renderOnboarding(s);
  }

  function renderOnboarding(s) {
    const overlay = $('onboardingOverlay');
    if (!overlay) return;
    const profiles = s.profiles || [];

    // Always-optional Setup Guide: only opens when user clicks "دليل الإعداد" (Cloudflare WARP auto-activates on startup)
    const shouldShow = Boolean(onboardingManualOpen);
    overlay.classList.toggle('open', shouldShow);
    if (!shouldShow) return;

    const closeBtn = $('btnObClose');
    if (closeBtn) {
      closeBtn.style.display = 'inline-flex';
      closeBtn.textContent = '✕ إغلاق الدليل';
    }

    const readyBar = $('obReadyBar');
    if (readyBar) {
      const importedCountries = profiles.filter((p) => p.kind !== 'warp');
      readyBar.classList.toggle('visible', importedCountries.length > 0);
      if (importedCountries.length > 0) {
        $('obReadyCount').textContent = `تمت إضافة ${importedCountries.length} ${importedCountries.length === 1 ? 'سيرفر دولة' : 'سيرفرات دول'} — جاهزة للاتصال`;
        const byCountry = new Map();
        for (const p of importedCountries) {
          const code = String(p.code || 'ZZ').toUpperCase() || 'ZZ';
          if (!byCountry.has(code)) {
            byCountry.set(code, {
              code,
              name: getCountryName(code, p.countryAr),
              count: 0
            });
          }
          byCountry.get(code).count++;
        }
        const chips = Array.from(byCountry.values()).slice(0, 7).map((c) => `
          <span class="ob-chip">
            <span class="flag-box">${getFlagSvg(c.code)}</span>
            <span>${esc(c.name)}</span>
            <span style="color:var(--text-muted);">(${c.count})</span>
          </span>
        `).join('');
        const extra = byCountry.size > 7 ? `<span class="ob-chip">+${byCountry.size - 7} دول</span>` : '';
        $('obCountryChips').innerHTML = chips + extra;
      }
    }
  }

  function renderChrome(s) {
    const profiles = s.profiles || [];
    const active = profiles.find((p) => p.id === s.activeProfileId) || null;
    const st = s.status || 'disconnected';

    const tbPill = $('tbStatusPill');
    tbPill.className = 'titlebar-status' + (st === 'connected' ? ' connected' : (st === 'connecting' || st === 'reconnecting') ? ' connecting' : '');
    if (st === 'connected') {
      $('tbStatusText').textContent = `متصل — ${active ? getCountryName(active.code, active.countryAr) : 'VPN'}`;
    } else if (st === 'connecting' || st === 'reconnecting') {
      $('tbStatusText').textContent = st === 'reconnecting'
        ? (s.lastError && s.lastError.includes('الإنترنت') ? 'بانتظار الإنترنت...' : 'جاري إعادة الاتصال...')
        : 'جاري التحقق من النفق...';
    } else {
      $('tbStatusText').textContent = 'غير متصل';
    }

    // Sidebar badges & subtle guide hint until at least 1 non-WARP country/server file is imported
    const onlineCount = profiles.filter((p) => p.lastProbe && p.lastProbe.ok).length;
    $('badgeServers').textContent = onlineCount > 0 ? `${onlineCount}/${profiles.length}` : String(profiles.length);

    const hasImportedCountry = profiles.some((p) => p.kind !== 'warp');
    const shouldPulseGuide = Boolean(s.ready && !hasImportedCountry);
    const guideBtn = $('btnOpenOnboardingServers');
    if (guideBtn) guideBtn.classList.toggle('guide-pulse', shouldPulseGuide);
    const navGuideDot = $('dotServersGuide');
    if (navGuideDot) navGuideDot.classList.toggle('visible', shouldPulseGuide);

    if (!s.ready || !s.appsLoaded) {
      $('badgeApps').textContent = '…';
    } else {
      const selectedApps = (s.apps || []).filter((a) => a.selected).length;
      $('badgeApps').textContent = String(selectedApps);
    }

    $('dotTimerActive').classList.toggle('visible', Boolean(s.timer && s.timer.enabled));

    // Sidebar footer mini info
    $('sbEngine').textContent = s.activeEngine || (s.hasSingBox && s.hasWireproxy ? 'WG + SB' : s.hasWireproxy ? 'wireproxy' : s.hasSingBox ? 'sing-box' : 'غير جاهز');
    $('sbPorts').textContent = st === 'connected' && s.httpPort ? `:${s.httpPort}` : '127.0.0.1';
    $('sbAdmin').textContent = s.serviceAvailable ? 'خدمة TUN (بدون UAC)' : s.isAdmin ? 'مسؤول (TUN)' : 'عادي (بدون خدمة)';
    $('sbAdmin').style.color = (s.serviceAvailable || s.isAdmin) ? 'var(--accent-bright)' : 'var(--amber)';
  }

  function renderDashboard(s) {
    const profiles = s.profiles || [];
    const active = profiles.find((p) => p.id === s.activeProfileId) || null;
    const st = s.status || 'disconnected';

    const hero = $('heroCard');
    hero.classList.remove('state-idle', 'state-connecting', 'state-connected');
    if (st === 'connected') hero.classList.add('state-connected');
    else if (st === 'connecting' || st === 'reconnecting') hero.classList.add('state-connecting');
    else hero.classList.add('state-idle');

    $('orbLabel').textContent = st === 'connected' ? 'إيقاف' : (st === 'connecting' || st === 'reconnecting') ? '...' : 'اتصال';
    $('heroTitle').textContent =
      st === 'connected' ? 'متصل ومُشفّر بالكامل' :
      st === 'connecting' ? 'جاري إنشاء والتحقق من النفق الآمن...' :
      st === 'reconnecting' ? (s.lastError || 'جاري إعادة الاتصال...') :
      st === 'error' ? (s.lastError || 'تعذر الاتصال بالـ VPN') : 'غير متصل بالـ VPN';

    const uptimeEl = $('heroUptime');
    uptimeEl.style.display = st === 'connected' ? 'inline-block' : 'none';
    if (st === 'connected' && s.connectedAt) {
      uptimeEl.textContent = formatHms(Date.now() - s.connectedAt);
    }

    const protoPill = $('heroProtoPill');
    if (active) {
      protoPill.style.display = 'inline-flex';
      protoPill.textContent = protocolLabel(active);
      $('heroFlag').innerHTML = getFlagSvg(active.kind === 'warp' ? 'WARP' : active.code);
      $('heroServerName').textContent = `${active.name} — ${getCountryName(active.code, active.countryAr)}`;
    } else {
      protoPill.style.display = 'none';
      $('heroFlag').innerHTML = getFlagSvg(s.warpProvisioning ? 'WARP' : 'ZZ');
      $('heroServerName').textContent = s.warpProvisioning
        ? 'جاري تفعيل Cloudflare WARP المجاني تلقائياً...'
        : profiles.length
          ? 'اختر سيرفراً أو اضغط «أسرع سيرفر تلقائي»'
          : 'اضغط «اتصال» لتفعيل Cloudflare WARP تلقائياً أو أضف دولاً من دليل الإعداد';
    }

    const exit = s.exitInfo || (active && active.lastProbe) || null;
    $('mExitIp').textContent = (st === 'connected' && exit && exit.ip) ? exit.ip : '—';
    $('mExitCountry').textContent = (st === 'connected' && exit && exit.loc)
      ? `${getCountryName(exit.loc)}${exit.colo ? ` (${exit.colo})` : ''}`
      : active ? getCountryName(active.code, active.countryAr) : '—';
    const msVal = (st === 'connected' && s.exitInfo && s.exitInfo.ms) || (active && active.lastProbe && active.lastProbe.ms);
    $('mPing').textContent = msVal ? `${msVal} ms` : '—';
    const qualVal = active && active.lastProbe && typeof active.lastProbe.quality === 'number' ? active.lastProbe.quality : null;
    $('mQuality').textContent = qualVal !== null ? `${qualVal}%` : '—';

    // Speedometer status
    const spPill = $('speedStatusPill');
    spPill.className = 'pill ' + (st === 'connected' ? 'pill-green' : '');
    spPill.textContent = st === 'connected' ? 'مباشر • 1s' : 'خامل';

    // Scope cards
    const mode = s.routingMode || 'system';
    document.querySelectorAll('#dashScopeGrid .scope-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.mode === mode);
    });

    // Security Strip dynamic details
    $('stripEngineSub').textContent = s.activeEngine
      ? `نشط الآن: ${s.activeEngine}${s.activeTun ? ' (TUN)' : ''}`
      : `${s.hasWireproxy ? 'WireGuard' : ''}${s.hasWireproxy && s.hasSingBox ? ' + ' : ''}${s.hasSingBox ? 'sing-box' : ''}` || 'جاهز للعمل';
    $('stripLoopbackSub').textContent = (st === 'connected' && s.httpPort)
      ? `HTTP :${s.httpPort} • SOCKS :${s.socksPort || '—'}`
      : 'غير مكشوف على الشبكة المحلية';
  }

  function renderServers(s) {
    const profiles = s.profiles || [];
    $('probingPill').style.display = s.probingAll ? 'inline-flex' : 'none';

    const autoSwOn = s.settings?.autoSwitchStrongest !== false;
    const chkSw = $('chkAutoSwitchServers');
    if (chkSw && chkSw.checked !== autoSwOn) chkSw.checked = autoSwOn;
    const swPill = $('autoSwitchPill');
    if (swPill) {
      swPill.className = 'pill ' + (autoSwOn ? 'pill-green' : '');
      swPill.textContent = autoSwOn ? 'نشط • فحص كل 20ث' : 'متوقف';
    }

    const q = serverQuery.trim().toLowerCase();
    const filtered = profiles.filter((p) => {
      if (serverFilter === 'proton' && p.kind !== 'proton') return false;
      if (serverFilter === 'warp' && p.kind !== 'warp') return false;
      if (serverFilter === 'v2ray' && !['vless', 'trojan', 'shadowsocks', 'vmess'].includes(p.protocol)) return false;
      if (serverFilter === 'fav' && !p.favorite) return false;
      if (q) {
        const hay = `${p.name || ''} ${p.code || ''} ${getCountryName(p.code, p.countryAr)} ${p.endpoint || ''} ${protocolLabel(p)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = $('countriesContainer');
    if (!filtered.length) {
      container.innerHTML = `<div class="empty-state">
        <div style="margin-bottom:8px;color:var(--text-muted);"><svg class="ui-ico lg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></div>
        <div style="font-weight:700;font-size:15px;color:var(--text-primary);margin-bottom:4px;">لا توجد سيرفرات مطابقة</div>
        <div style="font-size:12.5px;">جرّب تغيير البحث أو أضف سيرفر Cloudflare WARP / رابط VLESS من صفحة الأمان والاستيراد.</div>
      </div>`;
      return;
    }

    // Group by country code
    const groupsMap = new Map();
    for (const p of filtered) {
      const code = p.kind === 'warp' ? 'WARP' : (String(p.code || 'ZZ').toUpperCase() || 'ZZ');
      if (!groupsMap.has(code)) {
        groupsMap.set(code, {
          code,
          nameAr: p.kind === 'warp' ? 'Cloudflare WARP' : getCountryName(code, p.countryAr),
          items: []
        });
      }
      groupsMap.get(code).items.push(p);
    }

    const groups = Array.from(groupsMap.values()).map((g) => {
      g.items.sort((a, b) => {
        if (a.id === s.activeProfileId) return -1;
        if (b.id === s.activeProfileId) return 1;
        const qa = a.lastProbe?.ok ? (a.lastProbe.quality ?? 0) : -1;
        const qb = b.lastProbe?.ok ? (b.lastProbe.quality ?? 0) : -1;
        if (qb !== qa) return qb - qa;
        return (a.lastProbe?.ms ?? 99999) - (b.lastProbe?.ms ?? 99999);
      });
      const online = g.items.filter((x) => x.lastProbe && x.lastProbe.ok);
      const bestQuality = online.length ? Math.max(...online.map((x) => x.lastProbe.quality ?? 0)) : null;
      const bestPing = online.length ? Math.min(...online.map((x) => x.lastProbe.ms ?? 99999)) : null;
      const hasActive = g.items.some((x) => x.id === s.activeProfileId && s.status === 'connected');
      return { ...g, onlineCount: online.length, bestQuality, bestPing, hasActive };
    });

    groups.sort((a, b) => {
      if (a.hasActive !== b.hasActive) return a.hasActive ? -1 : 1;
      const qa = a.bestQuality ?? -1;
      const qb = b.bestQuality ?? -1;
      if (qb !== qa) return qb - qa;
      return (a.bestPing ?? 99999) - (b.bestPing ?? 99999);
    });

    // Auto-expand first group or active group if user hasn't opened any yet
    if (expandedCountries.size === 0 && groups.length > 0) {
      const act = groups.find((g) => g.hasActive) || groups[0];
      expandedCountries.add(act.code);
    }

    container.innerHTML = groups.map((g) => {
      const isExpanded = expandedCountries.has(g.code);
      const qVal = g.bestQuality !== null ? g.bestQuality : 0;
      const qClass = qVal >= 70 ? 'q-good' : qVal >= 40 ? 'q-mid' : 'q-bad';
      const pingText = g.bestPing !== null && g.bestPing < 99999 ? `${g.bestPing} ms` : '—';
      const rowsHtml = g.items.map((p) => {
        const isAct = p.id === s.activeProfileId && (s.status === 'connected' || s.status === 'connecting');
        const lp = p.lastProbe;
        const dotCls = !lp ? 'dot-unknown' : lp.status === 'online' ? 'dot-online' : lp.status === 'slow' ? 'dot-slow' : 'dot-offline';
        const pMs = lp && lp.ms ? `${lp.ms} ms` : '—';
        const pQ = lp && typeof lp.quality === 'number' ? `${lp.quality}%` : '—';
        const checking = probingIds.has(p.id);
        return `<div class="server-row ${isAct ? 'active' : ''}" data-pid="${esc(p.id)}">
          <div class="server-info">
            <span class="server-status-dot ${dotCls}"></span>
            <div style="min-width:0;">
              <div class="server-name">${esc(p.name)}</div>
              <div class="server-sub mono">${esc(protocolLabel(p))} • ${esc(p.endpoint || '')}</div>
            </div>
          </div>
          <div class="server-actions">
            <span class="ping-chip mono">${esc(pMs)}</span>
            <span class="pill ${lp?.ok ? 'pill-green' : ''}" style="min-width:46px;justify-content:center;">${esc(pQ)}</span>
            <button class="star-btn ${p.favorite ? 'fav' : ''}" data-act="fav" data-pid="${esc(p.id)}" title="تفضيل">${p.favorite ? '★' : '☆'}</button>
            <button class="btn btn-sm btn-icon" data-act="probe" data-pid="${esc(p.id)}" title="فحص عميق داخل النفق" ${checking ? 'disabled' : ''}>${checking ? '⏳' : '🔍'}</button>
            <button class="btn btn-sm ${isAct ? 'btn-danger' : 'btn-soft'}" data-act="${isAct ? 'disconnect' : 'connect'}" data-pid="${esc(p.id)}">${isAct ? 'قطع' : 'اتصال'}</button>
            <button class="btn btn-sm btn-icon" data-act="delete" data-pid="${esc(p.id)}" data-pname="${esc(p.name)}" title="حذف السيرفر">✕</button>
          </div>
        </div>`;
      }).join('');

      return `<div class="country-card ${isExpanded ? 'expanded' : ''} ${g.hasActive ? 'has-active' : ''}" data-cc="${esc(g.code)}">
        <div class="country-head" data-act="toggle-country" data-cc="${esc(g.code)}">
          <div class="country-head-main">
            <span class="svg-flag">${getFlagSvg(g.code)}</span>
            <div class="country-name-wrap">
              <div class="country-name">
                <span>${esc(g.nameAr)}</span>
                ${g.hasActive ? '<span class="pill pill-green">متصل</span>' : ''}
              </div>
              <div class="country-meta">${g.items.length} سيرفر • ${g.onlineCount} متصل متاح</div>
            </div>
          </div>
          <div class="country-head-right">
            <div class="quality-bar-wrap" title="أفضل جودة متاحة">
              <div class="quality-track"><div class="quality-fill ${qClass}" style="width:${qVal}%"></div></div>
              <span class="mono" style="font-size:11.5px;font-weight:700;min-width:34px;text-align:left;">${g.bestQuality !== null ? `${g.bestQuality}%` : '—'}</span>
            </div>
            <span class="ping-chip mono">${esc(pingText)}</span>
            <button class="btn btn-sm btn-primary" data-act="connect-country" data-cc="${esc(g.code)}">اتصال بالأسرع</button>
            <svg class="chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
          </div>
        </div>
        <div class="country-servers">${rowsHtml}</div>
      </div>`;
    }).join('');
  }

  function renderApps(s) {
    const hasSvc = Boolean(s.serviceAvailable);
    const canTun = Boolean(s.canTun || hasSvc || s.isAdmin);
    const mode = s.routingMode || 'system';

    // Mandatory centered permission gate inside Split Tunneling tab until Windows permission/service is granted
    const appsPage = $('page-apps');
    const appsContent = $('appsPageContent');
    const locked = Boolean(s.ready && !canTun);
    if (appsPage) appsPage.classList.toggle('apps-locked', locked);
    if (appsContent) appsContent.inert = locked;
    if (!locked && $('appsGateErr')) {
      $('appsGateErr').style.display = 'none';
      $('appsGateErr').textContent = '';
    }

    const admBadge = $('appsAdminBadge');
    const svcBtn = $('btnRelaunchAdmin');
    if (!s.ready) {
      admBadge.className = 'pill';
      admBadge.textContent = 'جاري التحقق...';
      svcBtn.style.display = 'none';
    } else if (hasSvc) {
      admBadge.className = 'pill pill-green';
      admBadge.textContent = 'خدمة TUN نشطة (بدون UAC)';
      svcBtn.style.display = 'none';
    } else if (s.isAdmin) {
      admBadge.className = 'pill pill-green';
      admBadge.textContent = 'مسؤول (TUN جاهز)';
      svcBtn.style.display = 'inline-flex';
      svcBtn.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg> تثبيت الخدمة (لإلغاء UAC)';
    } else {
      admBadge.className = 'pill pill-amber';
      admBadge.textContent = 'الخدمة غير مثبّتة';
      svcBtn.style.display = 'inline-flex';
      svcBtn.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg> تثبيت خدمة TUN (مرة واحدة)';
    }

    document.querySelectorAll('#appsModeSeg .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    if (mode === 'per_app') {
      $('splitModeBannerTitle').textContent = 'وضع التطبيقات المحددة فقط — توجيه مباشر على مستوى نظام ويندوز (TUN)';
      $('splitModeBannerDesc').textContent = canTun
        ? 'فعّل المفتاح بجانب أي متصفح أو برنامج مفتوح عندك (مثل Chrome أو Antigravity) ليمر اتصاله الحقيقي عبر الـ VPN مباشرة بدون إعادة فتحه، ويبقى باقي جهازك على اتصالك المباشر.'
        : 'اضغط «تثبيت خدمة TUN (مرة واحدة)» بالأعلى لتوجيه متصفحاتك وتطبيقاتك المفتوحة مباشرة عبر الـ VPN — وستعمل للأبد بدون رسائل موافقة ويندوز.';
    } else if (mode === 'system') {
      $('splitModeBannerTitle').textContent = 'وضع النظام كامل (جميع برامج ويندوز عبر الـ VPN)';
      $('splitModeBannerDesc').textContent = 'سيتم توجيه حركة جميع المتصفحات والتطبيقات على اللابتوب عبر نفق الـ VPN المشفّر.';
    } else {
      $('splitModeBannerTitle').textContent = 'وضع الاستثناء (الكل عبر الـ VPN ما عدا المحددة)';
      $('splitModeBannerDesc').textContent = canTun
        ? 'جميع برامج جهازك تمر عبر نفق الـ VPN باستثناء البرامج التي تفعّل مفتاحها أدناه (تبقى مباشرة).'
        : 'وضع الاستثناء يتطلب تثبيت خدمة الخلفية (مرة واحدة فقط) — اضغط «تثبيت خدمة TUN» بالأعلى.';
    }

    const lStrip = $('launchedAppsStrip');
    if (lStrip) lStrip.style.display = 'none';

    const apps = s.apps || [];
    const pillsEl = $('appCatPills');
    const grid = $('appsGrid');

    // Skeleton Loading while scanning real installed Windows apps (never show fake/empty readings before scan finishes!)
    if (!s.ready || !s.appsLoaded || s.appsScanning) {
      if (pillsEl) {
        pillsEl.innerHTML = [74, 86, 98, 82, 72].map((w) =>
          `<span class="pill-skeleton skeleton-shimmer" style="width:${w}px"></span>`
        ).join('');
      }
      if (grid) {
        const skelRows = Array.from({ length: 8 }, (_, idx) => {
          const w1 = 110 + ((idx * 29) % 65);
          const w2 = 70 + ((idx * 19) % 45);
          return `<div class="app-row app-row-skeleton" aria-hidden="true">
            <div class="app-row-main">
              <div class="skel-ico skeleton-shimmer"></div>
              <div class="app-meta" style="gap:7px;">
                <div class="skel-line skeleton-shimmer" style="width:${w1}px;height:13px;"></div>
                <div class="skel-line skeleton-shimmer" style="width:${w2}px;height:10px;"></div>
              </div>
            </div>
            <div class="app-row-actions">
              <div class="skel-pill skeleton-shimmer"></div>
              <div class="skel-switch skeleton-shimmer"></div>
            </div>
          </div>`;
        }).join('');
        grid.innerHTML = `<div class="apps-scanning-caption">
          <svg class="spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
          <span>جاري فحص وقراءة البرامج المثبّتة على جهازك...</span>
        </div>${skelRows}`;
      }
      return;
    }

    const CAT_LABELS = { browser: 'متصفح', dev: 'تطوير', chat: 'تواصل', media: 'وسائط', game: 'ألعاب', other: 'تطبيق' };
    const CAT_SVG = {
      browser: '<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
      dev: '<svg class="ui-ico" viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
      chat: '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      media: '<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
      game: '<svg class="ui-ico" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/></svg>',
      other: '<svg class="ui-ico" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18"/></svg>'
    };

    // Category filter pills with live counts
    if (pillsEl) {
      const cnt = {
        all: apps.length,
        selected: apps.filter(a => a.selected).length,
        running: apps.filter(a => a.running).length,
        browser: apps.filter(a => a.category === 'browser').length,
        dev: apps.filter(a => a.category === 'dev').length,
        chat: apps.filter(a => a.category === 'chat').length,
        media: apps.filter(a => a.category === 'media').length,
        game: apps.filter(a => a.category === 'game').length,
        other: apps.filter(a => a.category === 'other').length
      };
      const tabs = [
        ['all', `الكل (${cnt.all})`],
        ['selected', `المحددة (${cnt.selected})`],
        ['running', `قيد التشغيل (${cnt.running})`],
        ['browser', `المتصفحات (${cnt.browser})`],
        ['dev', `التطوير (${cnt.dev})`],
        ['chat', `التواصل (${cnt.chat})`],
        ['media', `الوسائط (${cnt.media})`],
        ['game', `الألعاب (${cnt.game})`],
        ['other', `أخرى (${cnt.other})`]
      ].filter(([k]) => k === 'all' || k === 'selected' || cnt[k] > 0);
      pillsEl.innerHTML = tabs.map(([k, lbl]) =>
        `<button class="filter-pill ${appCatFilter === k ? 'active' : ''}" data-appcat="${k}">${esc(lbl)}</button>`
      ).join('');
    }

    const q = appQuery.trim().toLowerCase();
    const filtered = apps.filter((a) => {
      if (appCatFilter === 'selected' && !a.selected) return false;
      if (appCatFilter === 'running' && !a.running) return false;
      if (!['all', 'selected', 'running'].includes(appCatFilter) && a.category !== appCatFilter) return false;
      if (!q) return true;
      return `${a.name || ''} ${a.exeName || ''} ${a.exePath || ''} ${a.category || ''} ${CAT_LABELS[a.category] || ''}`.toLowerCase().includes(q);
    });

    filtered.sort((a, b) => {
      if (Boolean(a.selected) !== Boolean(b.selected)) return a.selected ? -1 : 1;
      if (Boolean(a.running) !== Boolean(b.running)) return a.running ? -1 : 1;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
        <div style="margin-bottom:8px;color:var(--text-muted);"><svg class="ui-ico lg" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg></div>
        <div style="font-weight:700;color:var(--text-primary);margin-bottom:4px;">لا توجد برامج مطابقة</div>
        <div style="font-size:12.5px;">جرّب تغيير الفلتر أو اضغط «＋ إضافة تطبيق (.exe)» لإضافة أي برنامج يدوياً.</div>
      </div>`;
      return;
    }

    const isConn = s.status === 'connected';
    grid.innerHTML = filtered.map((a) => {
      const iconHtml = a.icon
        ? `<img class="app-icon-img" src="${esc(a.icon)}" alt="">`
        : (CAT_SVG[a.category] || CAT_SVG.other);
      const catLbl = CAT_LABELS[a.category] || 'تطبيق';
      const routedViaVpn = mode === 'system' || (mode === 'per_app' && a.selected) || (mode === 'exclude' && !a.selected);
      const routePill = isConn
        ? (routedViaVpn ? '<span class="pill pill-green">عبر الـ VPN</span>' : '<span class="pill">مباشر</span>')
        : (a.selected ? `<span class="pill ${mode === 'exclude' ? 'pill-amber' : 'pill-green'}">${mode === 'exclude' ? 'مستثنى' : 'مُدرج'}</span>` : '<span class="pill">مباشر</span>');
      return `<div class="app-row ${a.selected ? 'selected' : ''}" data-appid="${esc(a.id)}" title="${esc(a.exePath || a.exeName)}">
        <div class="app-row-main">
          <div class="app-icon-box">
            ${iconHtml}
            ${a.running ? '<span class="app-running-dot" title="يعمل الآن"></span>' : ''}
          </div>
          <div class="app-meta">
            <div class="app-title-line">
              <span class="app-title">${esc(a.name)}</span>
              ${a.running ? '<span class="app-cat-tag live">قيد التشغيل</span>' : `<span class="app-cat-tag">${esc(catLbl)}</span>`}
            </div>
            <div class="app-exe mono">${esc(a.exeName)}</div>
          </div>
        </div>
        <div class="app-row-actions">
          ${a.custom ? `<button class="btn btn-sm btn-icon" data-act="remove-custom-app" data-appid="${esc(a.id)}" title="إزالة">✕</button>` : ''}
          ${routePill}
          <label class="ios-switch" title="${a.selected ? 'مفعّل' : 'متوقّف'}">
            <input type="checkbox" data-act="toggle-app" data-appid="${esc(a.id)}" ${a.selected ? 'checked' : ''}>
            <span class="ios-slider"></span>
          </label>
        </div>
      </div>`;
    }).join('');
  }

  function renderTimerSection(s) {
    // Populate server pickers while preserving selection
    const profiles = s.profiles || [];
    const optsHtml = `<option value="">أسرع سيرفر تلقائي</option>` +
      profiles.map((p) => `<option value="${esc(p.id)}">${esc(getCountryName(p.code, p.countryAr))} — ${esc(p.name)}</option>`).join('');

    for (const selId of ['selectDurationServer', 'selectSchedServer']) {
      const sel = $(selId);
      if (!sel) continue;
      const prev = sel.value;
      if (sel.dataset.sig !== String(profiles.length) + ':' + (profiles[0]?.id || '')) {
        sel.innerHTML = optsHtml;
        sel.dataset.sig = String(profiles.length) + ':' + (profiles[0]?.id || '');
        if (prev) sel.value = prev;
      }
    }

    const t = s.timer;
    const banner = $('activeTimerBanner');
    if (t && t.enabled) {
      banner.style.display = 'flex';
      if (t.type === 'duration') {
        const isConn = s.status === 'connected';
        $('activeTimerDesc').textContent = t.action === 'connect'
          ? 'تشغيل تلقائي للـ VPN بعد انتهاء المؤقت'
          : (isConn ? 'الـ VPN يعمل الآن — إيقاف تلقائي عند انتهاء المؤقت' : 'جاري تشغيل الـ VPN — إيقاف تلقائي بعد انتهاء المؤقت');
        $('activeTimerTrackWrap').style.display = 'block';
        updateTimerCountdown();
      } else {
        $('activeTimerDesc').textContent = `جدولة ${t.daily ? 'يومية' : 'لمرة واحدة'}: تشغيل ${t.startTime} ◀ إيقاف ${t.endTime}`;
        $('activeTimerCountdown').textContent = `${t.startTime} → ${t.endTime}`;
        $('activeTimerTrackWrap').style.display = 'none';
      }
    } else {
      banner.style.display = 'none';
    }
  }

  function updateTimerCountdown() {
    const t = appState && appState.timer;
    if (!t || !t.enabled || t.type !== 'duration' || !t.endsAt) return;
    const remMs = Math.max(0, t.endsAt - Date.now());
    $('activeTimerCountdown').textContent = formatHms(remMs);
    const totalMs = Math.max(60000, (t.minutes || 1) * 60000);
    const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
    $('activeTimerBar').style.width = `${pct.toFixed(1)}%`;
  }

  function renderSettings(s) {
    const st = s.settings || {};
    $('setAutoFailover').checked = Boolean(st.autoFailover);
    $('setDohEnabled').checked = Boolean(st.dohEnabled);
    $('setLowMtu').checked = Boolean(st.lowMtu);
    $('setTunMode').checked = Boolean(st.tunMode);
    $('setMinimizeToTray').checked = Boolean(st.minimizeToTray);

    const hasSvc = Boolean(s.serviceAvailable);
    const badge = $('svcStatusBadge');
    const btn = $('btnServiceAction');
    if (badge) {
      badge.className = 'pill ' + (hasSvc ? 'pill-green' : 'pill-amber');
      badge.textContent = hasSvc ? 'مثبّتة ونشطة' : 'غير مثبّتة';
    }
    if (btn) {
      btn.className = hasSvc ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-primary';
      btn.textContent = hasSvc ? 'إزالة الخدمة' : 'تثبيت الخدمة (مرة واحدة)';
    }
  }

  function updateScheduleHint() {
    const sVal = $('inputSchedStart').value || '22:00';
    const eVal = $('inputSchedEnd').value || '06:00';
    const [sh, sm] = sVal.split(':').map(Number);
    const [eh, em] = eVal.split(':').map(Number);
    let diff = (eh * 60 + em) - (sh * 60 + sm);
    const overnight = diff <= 0;
    if (overnight) diff += 24 * 60;
    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    const txt = mins ? `${hrs}س ${mins}د` : `${hrs} ساعات`;
    $('schedDurationHint').textContent = overnight ? `${txt} (ليلي)` : txt;
  }

  // ═══ LIVE STATS HANDLER ═══
  function handleStats(stats) {
    if (!stats) return;
    lastStats = stats;
    const rx = stats.connected ? (Number(stats.rxBps) || 0) : 0;
    const tx = stats.connected ? (Number(stats.txBps) || 0) : 0;
    rxHistory.push(rx);
    rxHistory.shift();
    txHistory.push(tx);
    txHistory.shift();

    $('valDownSpeed').textContent = formatSpeed(rx);
    $('valUpSpeed').textContent = formatSpeed(tx);
    $('valSessionTotal').textContent = formatBytes((Number(stats.totalRx) || 0) + (Number(stats.totalTx) || 0));

    if (stats.connected && stats.uptimeMs >= 0) {
      $('heroUptime').style.display = 'inline-block';
      $('heroUptime').textContent = formatHms(stats.uptimeMs);
    }

    if (currentPage === 'dashboard') {
      drawSparkline();
    }
  }

  // ═══ ACTION HANDLERS ═══
  async function promptInstallService() {
    if (!api) return false;
    const ok = await openConfirm(
      'تثبيت خدمة الخلفية (مرة واحدة فقط)',
      'سيطلب ويندوز موافقتك هذه المرة فقط لتثبيت خدمة الخلفية الآمنة. بعدها سيفتح VPN PRO ويقسّم التطبيقات مباشرة للأبد بدون أي رسالة موافقة (UAC)، ويمكنك إزالتها بضغطة واحدة من الإعدادات في أي وقت.',
      'تثبيت الخدمة الآن',
      false
    );
    if (!ok) return false;
    showToast('جاري تثبيت وتشغيل خدمة الخلفية...', 'info');
    const res = await api.installService();
    if (res?.state) renderState(res.state);
    if (res?.ok) {
      showToast('تم تثبيت الخدمة بنجاح — لن تظهر رسالة موافقة ويندوز بعد الآن!', 'success');
      return true;
    }
    showToast(res?.error || 'تعذر تثبيت خدمة الخلفية', 'error');
    return false;
  }

  async function handleModeSwitch(mode) {
    if (!api) return;
    let res = await api.setRoutingMode(mode);
    if (res?.state) renderState(res.state);
    if (!res?.ok) {
      if (res?.requiresService || res?.requiresAdmin) {
        const installed = await promptInstallService();
        if (installed) {
          res = await api.setRoutingMode(mode);
          if (res?.state) renderState(res.state);
          if (res?.ok) {
            const names = { per_app: 'تطبيقات محددة فقط', system: 'النظام كامل', exclude: 'استثناء تطبيقات' };
            showToast(`تم التحويل إلى وضع: ${names[mode] || mode}`, 'success');
          }
        }
      } else {
        showToast(res?.error || 'تعذر تغيير نطاق التوجيه', 'error');
      }
    } else {
      const names = { per_app: 'تطبيقات محددة فقط', system: 'النظام كامل', exclude: 'استثناء تطبيقات' };
      showToast(`تم التحويل إلى وضع: ${names[mode] || mode}`, 'success');
    }
  }

  function bindEvents() {
    // Window controls
    $('btnWinMin').addEventListener('click', () => api && api.winMin());
    $('btnWinMax').addEventListener('click', () => api && api.winMax());
    $('btnWinClose').addEventListener('click', () => api && api.winClose());

    // Theme toggle with smooth circular View Transitions reveal (same as accounts-dashboard)
    let themeFxBusy = false;
    $('btnThemeToggle').addEventListener('click', (ev) => {
      if (themeFxBusy) return;
      const btn = $('btnThemeToggle');
      const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      const applyAndPersist = () => {
        applyTheme(next);
        if (currentPage === 'dashboard') drawSparkline();
      };
      btn.classList.remove('spin');
      void btn.offsetWidth;
      btn.classList.add('spin');
      setTimeout(() => btn.classList.remove('spin'), 520);

      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced || typeof document.startViewTransition !== 'function') {
        applyAndPersist();
      } else {
        themeFxBusy = true;
        const r = btn.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const maxR = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 8;
        try {
          const vt = document.startViewTransition(() => applyAndPersist());
          vt.ready.then(() => {
            document.documentElement.animate(
              { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxR}px at ${x}px ${y}px)`] },
              { duration: 560, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' }
            );
          }).catch(() => {});
          vt.finished.finally(() => { themeFxBusy = false; });
        } catch {
          applyAndPersist();
          themeFxBusy = false;
        }
      }
      if (api) {
        api.updateSettings({ theme: next }).catch(() => {});
      }
    });

    // Sidebar navigation
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchPage(btn.dataset.page));
    });

    // Modal controls
    $('btnModalCancel').addEventListener('click', () => closeConfirm(false));
    $('btnModalConfirm').addEventListener('click', () => closeConfirm(true));
    $('confirmModal').addEventListener('click', (e) => {
      if (e.target === $('confirmModal')) closeConfirm(false);
    });

    // Dashboard controls
    $('btnPowerOrb').addEventListener('click', async () => {
      if (!api || !appState) return;
      const st = appState.status;
      if (st === 'connected' || st === 'connecting' || st === 'reconnecting') {
        const res = await api.disconnect();
        if (res?.state) renderState(res.state);
        return;
      }
      if (appState.activeProfileId) {
        let res = await api.connect(appState.activeProfileId);
        if (res?.state) renderState(res.state);
        if (!res?.ok && res?.requiresService) {
          if (await promptInstallService()) {
            res = await api.connect(appState.activeProfileId);
            if (res?.state) renderState(res.state);
          }
        }
        if (!res?.ok && res?.error && !res?.requiresService) showToast(res.error, 'error');
      } else {
        let res = await api.connectFastest();
        if (res?.state) renderState(res.state);
        if (!res?.ok && res?.requiresService) {
          if (await promptInstallService()) {
            res = await api.connectFastest();
            if (res?.state) renderState(res.state);
          }
        }
        if (!res?.ok && res?.error && !res?.requiresService) showToast(res.error, 'error');
      }
    });

    $('btnFastestAuto').addEventListener('click', async () => {
      if (!api) return;
      const btn = $('btnFastestAuto');
      btn.disabled = true;
      try {
        let res = await api.connectFastest();
        if (res?.state) renderState(res.state);
        if (!res?.ok && res?.requiresService) {
          if (await promptInstallService()) {
            res = await api.connectFastest();
            if (res?.state) renderState(res.state);
          }
        }
        if (!res?.ok && !res?.requiresService) showToast(res?.error || 'لم يتم العثور على سيرفر متاح', 'error');
        else if (res?.ok && res.profile) showToast(`تم الاتصال بأسرع سيرفر: ${res.profile.name}`, 'success');
      } finally {
        btn.disabled = false;
      }
    });

    $('btnGotoServers').addEventListener('click', () => switchPage('servers'));
    $('btnGotoAppsFromDash').addEventListener('click', () => switchPage('apps'));

    document.querySelectorAll('#dashScopeGrid .scope-card').forEach((card) => {
      card.addEventListener('click', () => handleModeSwitch(card.dataset.mode));
    });

    // Servers page controls
    $('serverSearchInput').addEventListener('input', (e) => {
      serverQuery = e.target.value;
      if (appState) renderServers(appState);
    });

    document.querySelectorAll('#protoFilterPills .filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        serverFilter = pill.dataset.filter;
        document.querySelectorAll('#protoFilterPills .filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
        if (appState) renderServers(appState);
      });
    });

    $('btnRefreshProbes').addEventListener('click', async () => {
      if (!api) return;
      const res = await api.autoProbe(true);
      if (res?.state) renderState(res.state);
      showToast('تم تحديث سرعات السيرفرات', 'info');
    });

    $('btnQuickImportServers').addEventListener('click', () => switchPage('security'));

    const chkAutoSwitchServers = $('chkAutoSwitchServers');
    if (chkAutoSwitchServers) {
      chkAutoSwitchServers.addEventListener('change', async (e) => {
        if (!api) return;
        const on = Boolean(e.target.checked);
        const res = await api.updateSettings({ autoSwitchStrongest: on });
        if (res?.state) renderState(res.state);
        showToast(on ? 'تم تفعيل التبديل التلقائي للسيرفر الأقوى (فحص كل 20ث)' : 'تم إيقاف التبديل التلقائي للسيرفر الأقوى', 'info');
      });
    }

    const openOnboardingGuide = () => {
      onboardingManualOpen = true;
      if (appState) renderOnboarding(appState);
    };
    if ($('btnOpenOnboardingServers')) $('btnOpenOnboardingServers').addEventListener('click', openOnboardingGuide);
    if ($('btnOpenOnboardingSec')) $('btnOpenOnboardingSec').addEventListener('click', openOnboardingGuide);

    const closeOnboardingGuide = (gotoServers = false) => {
      onboardingManualOpen = false;
      onboardingDismissed = true;
      if ($('onboardingOverlay')) $('onboardingOverlay').classList.remove('open');
      if (gotoServers) {
        switchPage('servers');
      }
    };
    if ($('btnObClose')) $('btnObClose').addEventListener('click', () => closeOnboardingGuide(false));
    if ($('btnObEnterApp')) $('btnObEnterApp').addEventListener('click', () => closeOnboardingGuide(true));
    if ($('onboardingOverlay')) {
      $('onboardingOverlay').addEventListener('click', (e) => {
        if (e.target === $('onboardingOverlay')) closeOnboardingGuide(false);
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && onboardingManualOpen) closeOnboardingGuide(false);
    });

    if ($('obBtnOpenProtonWg')) {
      $('obBtnOpenProtonWg').addEventListener('click', () => api && api.openExternal('https://account.proton.me/vpn/WireGuard'));
    }
    if ($('obBtnOpenProtonSignup')) {
      $('obBtnOpenProtonSignup').addEventListener('click', () => api && api.openExternal('https://account.proton.me/signup?plan=free'));
    }

    const formatImportToast = (res, sourceLabel = '') => {
      const addedCount = Array.isArray(res?.added) ? res.added.length : Number(res?.added || 0);
      const cCount = Number(res?.countriesCount || 0);
      if (addedCount > 0) {
        const countryNote = cCount > 1 ? ` من ${cCount} دول` : '';
        const skipNote = res?.skipped ? ` (تخطّي ${res.skipped} مكرر)` : '';
        showToast(`تم استيراد ${addedCount} سيرفر${countryNote}${sourceLabel ? ' ' + sourceLabel : ''} وتصنيفها تلقائياً${skipNote}`, 'success');
      } else if (res?.skipped > 0) {
        showToast(`جميع الملفات المختارة موجودة مسبقاً (${res.skipped})`, 'info');
      } else if (res?.error && !res?.canceled) {
        showToast(res.error, 'error');
      } else if (!res?.canceled) {
        showToast('لم يتم العثور على ملفات WireGuard (.conf) جديدة صالحة', 'warn');
      }
    };

    const handleBatchDropFiles = async (fileList) => {
      if (!api) return;
      const files = Array.from(fileList || []).filter((f) => /\.(conf|zip)$/i.test(f.name));
      if (!files.length) {
        showToast('يرجى إفلات ملفات WireGuard (.conf) أو أرشيف (.zip) فقط', 'warn');
        return;
      }
      const items = [];
      for (const f of files.slice(0, 150)) {
        try {
          if (/\.zip$/i.test(f.name)) {
            const ab = await f.arrayBuffer();
            const bytes = new Uint8Array(ab);
            let bin = '';
            for (let i = 0; i < bytes.length; i += 8192) {
              bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
            }
            items.push({ name: f.name, zipB64: btoa(bin) });
          } else {
            items.push({ name: f.name, content: await f.text() });
          }
        } catch {}
      }
      const res = await api.importConfTexts(items);
      if (res?.state) renderState(res.state);
      formatImportToast(res);
    };

    const bindDropTarget = (el) => {
      if (!el) return;
      const stopEv = (e) => { e.preventDefault(); e.stopPropagation(); };
      ['dragenter', 'dragover'].forEach((evName) => {
        el.addEventListener(evName, (e) => {
          stopEv(e);
          el.classList.add('drag-over');
        });
      });
      ['dragleave', 'drop'].forEach((evName) => {
        el.addEventListener(evName, (e) => {
          stopEv(e);
          el.classList.remove('drag-over');
        });
      });
      el.addEventListener('drop', (e) => handleBatchDropFiles(e.dataTransfer?.files));
    };

    if ($('obBtnPickConf')) {
      $('obBtnPickConf').addEventListener('click', async () => {
        if (!api) return;
        const res = await api.importFiles();
        if (res?.state) renderState(res.state);
        formatImportToast(res);
      });
    }

    if ($('obBtnPickFolder')) {
      $('obBtnPickFolder').addEventListener('click', async () => {
        if (!api) return;
        const res = await api.importFolder();
        if (res?.state) renderState(res.state);
        formatImportToast(res, 'من المجلد');
      });
    }

    if ($('obBtnScanDownloads')) {
      $('obBtnScanDownloads').addEventListener('click', async () => {
        if (!api) return;
        const btn = $('obBtnScanDownloads');
        btn.disabled = true;
        try {
          const res = await api.scanDownloads();
          if (res?.state) renderState(res.state);
          formatImportToast(res, 'من التنزيلات');
        } finally {
          btn.disabled = false;
        }
      });
    }

    bindDropTarget($('obDropZone'));
    bindDropTarget($('secImportDropArea'));

    if ($('obBtnAddWarp')) {
      $('obBtnAddWarp').addEventListener('click', async () => {
        if (!api) return;
        const btn = $('obBtnAddWarp');
        btn.disabled = true;
        btn.textContent = 'جاري تجهيز Cloudflare WARP الخاص بك...';
        try {
          const res = await api.addWarp();
          if (res?.state) renderState(res.state);
          if (res?.ok) showToast('تم تفعيل Cloudflare WARP المجاني بنجاح!', 'success');
          else showToast(res?.error || 'تعذر تسجيل Cloudflare WARP', 'error');
        } finally {
          btn.disabled = false;
          if (appState) renderOnboarding(appState);
        }
      });
    }

    if ($('obBtnImportUri')) {
      $('obBtnImportUri').addEventListener('click', async () => {
        if (!api) return;
        const text = ($('obUriInput')?.value || '').trim();
        if (!text) {
          showToast('يرجى لصق رابط vless:// أو trojan:// أو ss:// أو vmess:// أولاً', 'warn');
          return;
        }
        const btn = $('obBtnImportUri');
        btn.disabled = true;
        try {
          const res = await api.importUri(text);
          if (res?.state) renderState(res.state);
          const addedCount = Array.isArray(res?.added) ? res.added.length : Number(res?.added || 0);
          if (res?.ok && addedCount > 0) {
            $('obUriInput').value = '';
            showToast(`تم استيراد ${addedCount} سيرفر بنجاح`, 'success');
          } else if (res?.ok && res?.skipped) {
            showToast(`الرابط موجود مسبقاً (${res.skipped})`, 'info');
          } else {
            showToast(res?.error || (res?.errors && res.errors[0]) || 'تعذر قراءة الرابط', 'error');
          }
        } finally {
          btn.disabled = false;
        }
      });
    }

    // Event delegation for countries & server rows
    $('countriesContainer').addEventListener('click', async (e) => {
      if (!api) return;
      const actionEl = e.target.closest('[data-act]');
      if (!actionEl) return;
      const act = actionEl.dataset.act;

      if (act === 'connect-country') {
        e.stopPropagation();
        const code = actionEl.dataset.cc;
        actionEl.disabled = true;
        try {
          const opts = code === 'WARP' ? { kind: 'warp' } : { code };
          let res = await api.connectFastest(opts);
          if (res?.state) renderState(res.state);
          if (!res?.ok && res?.requiresService && await promptInstallService()) {
            res = await api.connectFastest(opts);
            if (res?.state) renderState(res.state);
          }
          if (!res?.ok && !res?.requiresService) showToast(res?.error || 'تعذر الاتصال بسيرفر في هذه الدولة', 'error');
        } finally {
          actionEl.disabled = false;
        }
        return;
      }

      if (act === 'toggle-country') {
        const cc = actionEl.dataset.cc;
        if (expandedCountries.has(cc)) expandedCountries.delete(cc);
        else expandedCountries.add(cc);
        const card = actionEl.closest('.country-card');
        if (card) card.classList.toggle('expanded', expandedCountries.has(cc));
        return;
      }

      const pid = actionEl.dataset.pid;
      if (!pid) return;

      if (act === 'connect') {
        let res = await api.connect(pid);
        if (res?.state) renderState(res.state);
        if (!res?.ok && res?.requiresService && await promptInstallService()) {
          res = await api.connect(pid);
          if (res?.state) renderState(res.state);
        }
        if (!res?.ok && !res?.requiresService) showToast(res?.error || 'فشل الاتصال بالسيرفر', 'error');
      } else if (act === 'disconnect') {
        const res = await api.disconnect();
        if (res?.state) renderState(res.state);
      } else if (act === 'fav') {
        const res = await api.toggleFavorite(pid);
        if (res?.state) renderState(res.state);
      } else if (act === 'probe') {
        probingIds.add(pid);
        if (appState) renderServers(appState);
        try {
          const res = await api.probe(pid, true);
          if (res?.state) renderState(res.state);
          if (res?.ok && res.probe?.ok) {
            showToast(`فحص عميق ناجح: ${res.probe.ms}ms (${res.probe.ip || res.probe.loc || 'متاح'})`, 'success');
          } else {
            showToast(res?.error || res?.probe?.error || 'السيرفر لم يستجب للفحص العميق', 'warn');
          }
        } finally {
          probingIds.delete(pid);
          if (appState) renderServers(appState);
        }
      } else if (act === 'delete') {
        const name = actionEl.dataset.pname || 'هذا السيرفر';
        const confirmed = await openConfirm('حذف السيرفر', `هل أنت متأكد من حذف «${name}» نهائياً من الخزنة المشفّرة؟`, 'حذف نهائي', true);
        if (confirmed) {
          const res = await api.deleteProfile(pid);
          if (res?.state) renderState(res.state);
          showToast('تم حذف السيرفر', 'info');
        }
      }
    });

    // Apps page controls
    document.querySelectorAll('#appsModeSeg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => handleModeSwitch(btn.dataset.mode));
    });

    const appCatPills = $('appCatPills');
    if (appCatPills) {
      appCatPills.addEventListener('click', (e) => {
        const pill = e.target.closest('[data-appcat]');
        if (!pill) return;
        appCatFilter = pill.dataset.appcat || 'all';
        if (appState) renderApps(appState);
      });
    }

    $('btnRelaunchAdmin').addEventListener('click', async () => {
      if (!api) return;
      const btn = $('btnRelaunchAdmin');
      btn.disabled = true;
      try {
        await promptInstallService();
      } finally {
        btn.disabled = false;
      }
    });

    const btnAppsGateGrant = $('btnAppsGateGrant');
    if (btnAppsGateGrant) {
      btnAppsGateGrant.addEventListener('click', async () => {
        if (!api || btnAppsGateGrant.disabled) return;
        const errEl = $('appsGateErr');
        const oldHtml = btnAppsGateGrant.innerHTML;
        btnAppsGateGrant.disabled = true;
        if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
        btnAppsGateGrant.innerHTML = '<svg class="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg><span>جاري طلب الإذن وتفعيل تقسيم التطبيقات...</span>';
        try {
          const res = await api.installService();
          if (res?.state) renderState(res.state);
          if (res?.ok) {
            showToast('تم منح الإذن وتفعيل تقسيم التطبيقات بنجاح!', 'success');
          } else {
            const msg = res?.error || 'لم يتم منح الإذن — اضغط الزر مجدداً ووافق على رسالة ويندوز لتفعيل الصفحة.';
            if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
            showToast(msg, 'warn');
          }
        } catch (e) {
          const msg = e?.message || 'لم يتم منح الإذن — يرجى المحاولة مجدداً والموافقة على رسالة ويندوز.';
          if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
          showToast(msg, 'error');
        } finally {
          btnAppsGateGrant.disabled = false;
          btnAppsGateGrant.innerHTML = oldHtml;
        }
      });
    }

    const btnServiceAction = $('btnServiceAction');
    if (btnServiceAction) {
      btnServiceAction.addEventListener('click', async () => {
        if (!api) return;
        btnServiceAction.disabled = true;
        try {
          if (appState && appState.serviceAvailable) {
            const ok = await openConfirm(
              'إزالة خدمة الخلفية',
              'سيتم إيقاف وإزالة خدمة «DeraaVpnService» بالكامل من ويندوز وحذف ملفات الإعداد المؤقتة الخاصة بها. هل تريد المتابعة؟',
              'إزالة الخدمة',
              true
            );
            if (ok) {
              const res = await api.uninstallService();
              if (res?.state) renderState(res.state);
              if (res?.ok) showToast('تمت إزالة خدمة الخلفية بالكامل من ويندوز', 'info');
              else showToast(res?.error || 'تعذر إزالة الخدمة', 'error');
            }
          } else {
            await promptInstallService();
          }
        } finally {
          btnServiceAction.disabled = false;
        }
      });
    }

    $('appSearchInput').addEventListener('input', (e) => {
      appQuery = e.target.value;
      if (appState) renderApps(appState);
    });

    $('btnScanApps').addEventListener('click', async () => {
      if (!api) return;
      const btn = $('btnScanApps');
      btn.disabled = true;
      try {
        const res = await api.scanApps();
        if (res?.state) renderState(res.state);
        showToast(`تم تحديث قائمة البرامج (${(res?.apps || []).length} برنامج)`, 'info');
      } finally {
        btn.disabled = false;
      }
    });

    $('btnPickAppExe').addEventListener('click', async () => {
      if (!api) return;
      const res = await api.pickAppExe();
      if (res?.state) renderState(res.state);
      if (res?.ok && res.app) showToast(`تمت إضافة البرنامج: ${res.app.name}`, 'success');
      else if (res?.error && !res?.canceled) showToast(res.error, 'error');
    });

    $('appsGrid').addEventListener('change', async (e) => {
      if (!api) return;
      const inp = e.target.closest('input[data-act="toggle-app"]');
      if (!inp) return;
      const res = await api.toggleApp(inp.dataset.appid, inp.checked);
      if (res?.state) renderState(res.state);
    });

    $('appsGrid').addEventListener('click', async (e) => {
      if (!api) return;
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      const appId = btn.dataset.appid;

      if (act === 'launch-app') {
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = '⏳ جاري التشغيل...';
        try {
          const res = await api.launchAppViaVpn(appId);
          if (res?.state) renderState(res.state);
          if (res?.ok) {
            showToast(`تم تشغيل ${res.app?.name || 'البرنامج'} معزولاً عبر الـ VPN (منفذ ${res.httpPort || ''})`, 'success');
          } else {
            showToast(res?.error || 'تعذر تشغيل البرنامج عبر الـ VPN', 'error');
          }
        } finally {
          btn.disabled = false;
          btn.textContent = oldText;
        }
      } else if (act === 'remove-custom-app') {
        const res = await api.removeCustomApp(appId);
        if (res?.state) renderState(res.state);
        showToast('تمت إزالة البرنامج المخصص', 'info');
      }
    });

    // Timer & Schedule controls
    document.querySelectorAll('#timerModeSeg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        timerUiMode = btn.dataset.tmode;
        document.querySelectorAll('#timerModeSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        $('panelTimerDuration').style.display = timerUiMode === 'duration' ? 'flex' : 'none';
        $('panelTimerWindow').style.display = timerUiMode === 'window' ? 'flex' : 'none';
      });
    });

    document.querySelectorAll('#presetGrid .preset-card').forEach((card) => {
      card.addEventListener('click', () => {
        const mins = Number(card.dataset.mins) || 30;
        $('inputTimerHours').value = Math.floor(mins / 60);
        $('inputTimerMins').value = mins % 60;
        document.querySelectorAll('#presetGrid .preset-card').forEach((c) => c.classList.toggle('active', c === card));
      });
    });

    const syncCustomHm = () => {
      const total = (Number($('inputTimerHours').value) || 0) * 60 + (Number($('inputTimerMins').value) || 0);
      document.querySelectorAll('#presetGrid .preset-card').forEach((c) => {
        c.classList.toggle('active', Number(c.dataset.mins) === total);
      });
    };
    $('inputTimerHours').addEventListener('input', syncCustomHm);
    $('inputTimerMins').addEventListener('input', syncCustomHm);

    document.querySelectorAll('#timerActionSeg .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        timerAction = btn.dataset.action;
        document.querySelectorAll('#timerActionSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    $('btnStartDurationTimer').addEventListener('click', async () => {
      if (!api) return;
      const mins = (Number($('inputTimerHours').value) || 0) * 60 + (Number($('inputTimerMins').value) || 0);
      if (mins < 1) {
        showToast('يرجى تحديد مدة لا تقل عن دقيقة واحدة', 'warn');
        return;
      }
      const cfg = {
        type: 'duration',
        action: timerAction,
        minutes: mins,
        profileId: $('selectDurationServer').value || undefined
      };
      const btn = $('btnStartDurationTimer');
      const prevTxt = btn.textContent;
      btn.disabled = true;
      btn.textContent = timerAction === 'disconnect' ? 'جاري تشغيل الـ VPN...' : 'جاري التفعيل...';
      try {
        let res = await api.setTimer(cfg);
        if (res?.state) renderState(res.state);
        if (!res?.ok && res?.requiresService && await promptInstallService()) {
          res = await api.setTimer(cfg);
          if (res?.state) renderState(res.state);
        }
        if (res?.ok) {
          showToast(
            timerAction === 'disconnect'
              ? `تم تشغيل الـ VPN وسيُفصل تلقائياً بعد ${mins} دقيقة`
              : `تم تفعيل التشغيل المؤجّل بعد ${mins} دقيقة`,
            'success'
          );
        } else if (!res?.requiresService) {
          showToast(res?.error || 'تعذر تفعيل المؤقت', 'error');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = prevTxt;
      }
    });

    $('inputSchedStart').addEventListener('input', updateScheduleHint);
    $('inputSchedEnd').addEventListener('input', updateScheduleHint);

    $('btnSaveSchedule').addEventListener('click', async () => {
      if (!api) return;
      const startTime = $('inputSchedStart').value || '22:00';
      const endTime = $('inputSchedEnd').value || '06:00';
      const daily = $('chkSchedDaily').checked;
      const profileId = $('selectSchedServer').value || undefined;
      const res = await api.setTimer({ type: 'window', startTime, endTime, daily, profileId });
      if (res?.state) renderState(res.state);
      if (res?.ok) showToast(`تم تفعيل الجدولة (${startTime} ◀ ${endTime})`, 'success');
      else showToast(res?.error || 'تعذر حفظ الجدولة', 'error');
    });

    $('btnCancelTimer').addEventListener('click', async () => {
      if (!api) return;
      const res = await api.cancelTimer();
      if (res?.state) renderState(res.state);
      showToast('تم إلغاء المؤقت', 'info');
    });

    // Security & Settings toggles
    const bindSettingToggle = (elId, key) => {
      $(elId).addEventListener('change', async (e) => {
        if (!api) return;
        const val = e.target.checked;
        const res = await api.updateSettings({ [key]: val });
        if (res?.state) renderState(res.state);
        if (!res?.ok) {
          e.target.checked = !val;
          if (res?.requiresService || res?.requiresAdmin) {
            const installed = await promptInstallService();
            if (installed) {
              const retry = await api.updateSettings({ [key]: val });
              if (retry?.state) renderState(retry.state);
            }
          } else {
            showToast(res?.error || 'تعذر حفظ الإعداد', 'error');
          }
        }
      });
    };

    bindSettingToggle('setAutoFailover', 'autoFailover');
    bindSettingToggle('setDohEnabled', 'dohEnabled');
    bindSettingToggle('setLowMtu', 'lowMtu');
    bindSettingToggle('setTunMode', 'tunMode');
    bindSettingToggle('setMinimizeToTray', 'minimizeToTray');

    // URI / WARP / .conf Imports
    $('btnImportUri').addEventListener('click', async () => {
      if (!api) return;
      const text = $('uriImportInput').value.trim();
      if (!text) {
        showToast('يرجى لصق رابط vless:// أو trojan:// أو ss:// أو vmess:// أولاً', 'warn');
        return;
      }
      const btn = $('btnImportUri');
      btn.disabled = true;
      try {
        const res = await api.importUri(text);
        if (res?.state) renderState(res.state);
        if (res?.ok) {
          $('uriImportInput').value = '';
          const added = Array.isArray(res.added) ? res.added.length : Number(res.added || 0);
          const skipped = res.skipped || 0;
          showToast(`تم استيراد ${added} سيرفر${skipped ? ` (تم تخطي ${skipped} مكرر)` : ''}`, added > 0 ? 'success' : 'info');
        } else {
          showToast(res?.error || (res?.errors && res.errors[0]) || 'تعذر قراءة الرابط', 'error');
        }
      } finally {
        btn.disabled = false;
      }
    });

    $('btnAddWarp').addEventListener('click', async () => {
      if (!api) return;
      const btn = $('btnAddWarp');
      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = '⏳ جاري التسجيل...';
      try {
        const res = await api.addWarp();
        if (res?.state) renderState(res.state);
        if (res?.ok) showToast(`تمت إضافة Cloudflare WARP بنجاح!`, 'success');
        else showToast(res?.error || 'تعذر تسجيل Cloudflare WARP', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = old;
      }
    });

    $('btnImportConfFiles').addEventListener('click', async () => {
      if (!api) return;
      const res = await api.importFiles();
      if (res?.state) renderState(res.state);
      formatImportToast(res);
    });

    if ($('btnImportFolder')) {
      $('btnImportFolder').addEventListener('click', async () => {
        if (!api) return;
        const res = await api.importFolder();
        if (res?.state) renderState(res.state);
        formatImportToast(res, 'من المجلد');
      });
    }

    // Security Diagnostics
    $('btnRunDiagnostics').addEventListener('click', async () => {
      if (!api) return;
      const btn = $('btnRunDiagnostics');
      btn.disabled = true;
      btn.textContent = '⏳ جاري الفحص...';
      try {
        const res = await api.diagnostics();
        if (res?.direct) {
          const d = res.direct;
          $('diagDirectIp').textContent = d.ok ? (d.ip || '—') : 'غير متاح';
          $('diagDirectMeta').textContent = d.ok
            ? `${getCountryName(d.loc)}${d.colo ? ` (${d.colo})` : ''} • ${d.ms || '—'} ms`
            : (d.error || 'تعذر الاتصال المباشر');
        }
        if (res?.vpn) {
          const v = res.vpn;
          $('diagVpnIp').textContent = v.ok ? (v.ip || '—') : 'فشل الفحص';
          $('diagVpnMeta').textContent = v.ok
            ? `${getCountryName(v.loc)}${v.colo ? ` (${v.colo})` : ''} • ${v.ms || '—'} ms`
            : (v.error || 'النفق لا يستجيب');
        } else {
          $('diagVpnIp').textContent = 'غير متصل';
          $('diagVpnMeta').textContent = 'قم بالاتصال بسيرفر VPN أولاً لفحص عنوان الخروج';
        }
        const checks = res?.checks || [];
        $('diagChecklist').innerHTML = checks.map((c) => `
          <div class="diag-check-item">
            <div style="display:flex;align-items:center;gap:8px;">
              <span>${c.ok ? '✅' : '⚠️'}</span>
              <span style="font-weight:700;">${esc(c.label)}</span>
            </div>
            <span class="pill ${c.ok ? 'pill-green' : 'pill-amber'}">${esc(c.detail || (c.ok ? 'سليم' : 'تنبيه'))}</span>
          </div>
        `).join('');
        showToast('اكتمل فحص الـ IP والأمان', 'success');
      } catch (err) {
        showToast(err?.message || 'حدث خطأ أثناء الفحص', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '🔍 فحص الـ IP والأمان';
      }
    });

    window.addEventListener('resize', () => {
      if (currentPage === 'dashboard') drawSparkline();
    });

    // Developer footer WhatsApp contact links & modal
    const devModal = $('devContactModal');
    const closeDevModal = () => devModal && devModal.classList.remove('open');
    document.querySelectorAll('[data-dev-contact]').forEach((el) => {
      el.addEventListener('click', () => devModal && devModal.classList.add('open'));
    });
    document.querySelectorAll('[data-open-url]').forEach((el) => {
      el.addEventListener('click', () => {
        const url = el.getAttribute('data-open-url');
        if (url && api) api.openExternal(url);
        closeDevModal();
      });
    });
    if ($('btnDevModalClose')) $('btnDevModalClose').addEventListener('click', closeDevModal);
    if (devModal) {
      devModal.addEventListener('click', (e) => {
        if (e.target === devModal) closeDevModal();
      });
    }
  }

  // ═══ INITIALIZATION ═══
  async function init() {
    try {
      const savedTheme = localStorage.getItem('deraa_theme');
      if (savedTheme === 'light' || savedTheme === 'dark') applyTheme(savedTheme);
    } catch (_) {}

    bindEvents();
    updateScheduleHint();
    drawSparkline();

    // 1s tick for uptime & timer countdown
    setInterval(() => {
      if (appState && appState.status === 'connected' && appState.connectedAt) {
        $('heroUptime').textContent = formatHms(Date.now() - appState.connectedAt);
      }
      updateTimerCountdown();
    }, 1000);

    if (!api) {
      showToast('تنبيه: واجهة window.vpnApi غير متوفرة', 'warn');
      return;
    }

    api.onState((s) => renderState(s));
    api.onStats((st) => handleStats(st));
    api.onToast((t) => {
      if (t && t.message) showToast(t.message, t.type || 'info');
    });

    try {
      const initial = await api.getState();
      renderState(initial);
    } catch (err) {
      showToast(err?.message || 'تعذر تحميل حالة الـ VPN', 'error');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
