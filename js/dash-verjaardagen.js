const HA_URL = window.location.origin.startsWith('http') && window.location.hostname !== '' && window.location.hostname !== 'localhost'
    ? window.location.origin : 'http://192.168.0.220:8123';
  const MANUAL_TOKEN_KEY = 'hass_manual_token';
  const THEME_KEY = 'hass_dashboard_theme';

  function applyTheme(m) {
    const r = document.documentElement, b = document.getElementById('theme-toggle');
    if (m === 'light') { r.setAttribute('data-theme', 'light'); b.textContent = '☀️ Licht'; }
    else if (m === 'dark') { r.setAttribute('data-theme', 'dark'); b.textContent = '🌙 Donker'; }
    else { r.removeAttribute('data-theme'); b.textContent = '🌓 Auto'; }
  }
  let curTheme = localStorage.getItem(THEME_KEY) || 'auto';
  applyTheme(curTheme);
  document.getElementById('theme-toggle').addEventListener('click', () => {
    const o = ['auto', 'light', 'dark'];
    curTheme = o[(o.indexOf(curTheme) + 1) % 3];
    if (curTheme === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, curTheme);
    applyTheme(curTheme);
  });

  setInterval(() => document.getElementById('clock').textContent = new Date().toLocaleTimeString('nl-BE'), 1000);
  document.getElementById('clock').textContent = new Date().toLocaleTimeString('nl-BE');

  function getAuthToken() {
    const manual = localStorage.getItem(MANUAL_TOKEN_KEY);
    if (manual) return manual;
    try {
      const raw = localStorage.getItem('hassTokens') || (window.parent && window.parent.localStorage && window.parent.localStorage.getItem('hassTokens'));
      if (raw) { const p = JSON.parse(raw); if (p && p.access_token) return p.access_token; }
    } catch (e) {}
    return null;
  }

  function openTokenModal(msg = '') {
    const el = document.getElementById('token-error');
    el.textContent = msg; el.style.display = msg ? 'block' : 'none';
    document.getElementById('token-modal').classList.add('open');
  }
  document.getElementById('token-reset-btn').addEventListener('click', () => openTokenModal());
  document.getElementById('token-save-btn').addEventListener('click', async () => {
    const val = document.getElementById('token-input').value.trim();
    if (!val) return;
    localStorage.setItem(MANUAL_TOKEN_KEY, val);
    authPaused = false;
    try {
      await fetchAllStates();
      document.getElementById('token-input').value = '';
      document.getElementById('token-modal').classList.remove('open');
      refresh();
    } catch (e) {
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dash-verjaardagen.html.`);
    }
  });

  let authPaused = false;
  async function fetchAllStates() {
    if (authPaused) throw new Error('Wachten op geldig token');
    const token = getAuthToken();
    if (!token) { authPaused = true; openTokenModal(); throw new Error('Geen token'); }
    const res = await fetch(`${HA_URL}/api/states`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401 || res.status === 403) { authPaused = true; openTokenModal(); throw new Error('Ongeldig token'); }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    authPaused = false;
    return res.json();
  }

  const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  function formatDate(raw) {
    if (!raw) return 'Onbekend';
    const p = String(raw).split('T')[0].split('-');
    if (p.length !== 3) return 'Onbekend';
    const y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d) || m < 1 || m > 12) return 'Onbekend';
    return `${d} ${MONTHS[m - 1]}${y > 1901 ? ' ' + y : ' (onbekend jaar)'}`;
  }

  async function refresh() {
    const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
    try {
      const list = await fetchAllStates();
      pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
      document.getElementById('status-sub').textContent = 'Verjaardagen & jubilea actief';

      const items = list
        .filter(s => s.entity_id.startsWith('sensor.anniversary_'))
        .map(s => {
          const full = (s.attributes?.friendly_name || s.entity_id).replace(/anniversary_/gi, '').replace(/_/g, ' ');
          const isWedding = full.toLowerCase().startsWith('huwelijksverjaardag ');
          const name = full.replace(/^huwelijksverjaardag /i, '').replace(/^verjaardag /i, '');
          const days = parseInt(s.state, 10);
          return {
            name,
            isWedding,
            years: s.attributes?.years_at_anniversary ?? '-',
            dateStr: formatDate(s.attributes?.date),
            daysNum: isNaN(days) ? 999 : days,
            daysRaw: s.state !== 'unknown' ? s.state : '-'
          };
        })
        .sort((a, b) => a.daysNum - b.daysNum);

      const bdayCount = items.filter(i => !i.isWedding).length;
      const wedCount = items.filter(i => i.isWedding).length;
      document.getElementById('total-count').innerHTML = `<span class="cnt-line">🎂 ${bdayCount} personen</span><span class="sep"> • </span><span class="cnt-line">🎉 ${wedCount} huwelijken</span>`;

      const nextAvatarFallback = (img) => {
        const urls = JSON.parse(img.dataset.fallbacks || '[]');
        if (urls.length > 0) {
          img.src = urls.shift();
          img.dataset.fallbacks = JSON.stringify(urls);
        } else {
          img.style.display = 'none';
          img.nextElementSibling.style.display = 'inline';
        }
      };
      window.nextAvatarFallback = nextAvatarFallback;

      const renderIco = (i, fallback) => {
        if (i.isWedding) return `<span class="anniv-ico">${fallback}</span>`;
        const origFirst = i.name.trim().split(/\s+/)[0];
        const rawFirst = origFirst.toLowerCase();
        const capFirst = rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1);
        const upperFirst = rawFirst.toUpperCase();
        const names = [...new Set([capFirst, origFirst, rawFirst, upperFirst])];
        const exts = ['png', 'PNG', 'jpg', 'JPG', 'jpeg', 'webp'];
        const urls = [];
        for (const n of names) {
          for (const ext of exts) {
            urls.push(`${HA_URL}/local/img/personen/${encodeURIComponent(n)}.${ext}`);
          }
        }
        const firstUrl = urls.shift();
        const fallbacksAttr = JSON.stringify(urls).replace(/"/g, '&quot;');
        return `<img class="anniv-avatar" src="${firstUrl}" data-fallbacks="${fallbacksAttr}" alt="${i.name}" onerror="window.nextAvatarFallback(this)"><span class="anniv-ico" style="display:none;">${fallback}</span>`;
      };

      // Aankomend (0-7 dagen)
      const upcoming = items.filter(i => i.daysNum >= 0 && i.daysNum <= 7);
      const upWrap = document.getElementById('upcoming-wrap');
      if (upcoming.length === 0) {
        upWrap.innerHTML = '<div class="empty-msg">Geen verjaardagen in de komende week</div>';
      } else {
        upWrap.innerHTML = `<div class="anniv-grid">${upcoming.map(i => {
          const ico = i.daysNum === 0 ? '🎉' : i.daysNum === 1 ? '🎂' : i.daysNum === 2 ? '🎁' : '📅';
          const when = i.daysNum === 0 ? 'Vandaag!' : i.daysNum === 1 ? 'Morgen' : i.daysNum === 2 ? 'Overmorgen' : `Over ${i.daysNum} d`;
          const cls = i.daysNum === 0 ? 'today' : 'soon';
          const line1 = `${i.isWedding ? 'Huwelijk' : 'Verjaardag'}: <strong>${i.dateStr}</strong>`;
          const line2 = i.isWedding ? `<strong style="color:var(--info);">${i.years}</strong> jaar getrouwd` : `Wordt <strong style="color:var(--info);">${i.years}</strong> jaar oud`;
          return `<div class="anniv-item ${cls}">
            <div class="anniv-left">${renderIco(i, ico)}<div><div class="anniv-name">${i.name}</div><div class="anniv-meta">${line1}<br>${line2}</div></div></div>
            <span class="days-badge">${when}</span>
          </div>`;
        }).join('')}</div>`;
      }

      // Alle verjaardagen
      document.getElementById('all-grid').innerHTML = items.map(i => {
        const ico = i.isWedding ? '🎉' : '🎂';
        const line1 = `${i.isWedding ? 'Huwelijk' : 'Verjaardag'}: <strong>${i.dateStr}</strong>`;
        const line2 = i.isWedding ? `<strong style="color:var(--info);">${i.years}</strong> jaar getrouwd` : `Wordt <strong style="color:var(--info);">${i.years}</strong> jaar oud`;
        const sub = `${line1}<br>${line2}`;
        const when = i.daysNum === 0 ? 'Vandaag!' : i.daysNum === 1 ? 'Morgen' : `${i.daysRaw} d`;
        const cls = i.daysNum === 0 ? 'today' : i.daysNum <= 7 ? 'soon' : '';
        return `<div class="anniv-item ${cls}">
          <div class="anniv-left">${renderIco(i, ico)}<div><div class="anniv-name">${i.name}</div><div class="anniv-meta">${sub}</div></div></div>
          <span class="days-badge">${when}</span>
        </div>`;
      }).join('');
    } catch (e) {
      pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
      document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
    }
  }
  refresh();
  setInterval(refresh, 30000);
