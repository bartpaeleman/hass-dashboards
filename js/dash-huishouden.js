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

  function updateDateTime() {
    const now = new Date();
    document.getElementById('clock').textContent = now.toLocaleTimeString('nl-BE');
    document.getElementById('date-line').textContent = now.toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  setInterval(updateDateTime, 1000);
  updateDateTime();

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
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dash-huishouden.html.`);
    }
  });

  let authPaused = false;
  async function fetchAllStates() {
    if (authPaused) throw new Error('Wachten op geldig token');
    const token = getAuthToken();
    if (!token) { authPaused = true; openTokenModal(); throw new Error('Geen token'); }
    const res = await fetch(`${HA_URL}/api/states`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401 || res.status === 403) { authPaused = true; localStorage.removeItem(MANUAL_TOKEN_KEY); openTokenModal(); throw new Error('Ongeldig token'); }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    authPaused = false;
    return res.json();
  }

  async function callService(domain, service, data = {}) {
    const token = getAuthToken();
    if (!token) return;
    await fetch(`${HA_URL}/api/services/${domain}/${service}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    setTimeout(refresh, 400);
  }

  let currentLockState = 'locked';
  document.getElementById('alarm-card').addEventListener('click', () => callService('input_text', 'set_value', { entity_id: 'input_text.actieve_zone', value: 'Geen melding' }));
  document.getElementById('tv-pauze-btn').addEventListener('click', () => callService('script', 'tvpauze_stop', {}));
  document.getElementById('door-lock-tile').addEventListener('click', () => {
    callService('lock', currentLockState === 'unlocked' ? 'lock' : 'unlock', { entity_id: 'lock.front_door' });
  });

  function toggleEntity(entityId) {
    const domain = entityId.split('.')[0];
    callService(domain, 'toggle', { entity_id: entityId });
  }
  window.toggleEntity = toggleEntity;

  document.getElementById('sel-wekkerkeuze').addEventListener('change', (e) => {
    callService('input_select', 'select_option', { entity_id: 'input_select.wekkerkeuze', option: e.target.value });
  });

  const dagSel = document.getElementById('inp-wekker-dag');
  const maandSel = document.getElementById('inp-wekker-maand');
  const jaarSel = document.getElementById('inp-wekker-jaar');
  const uurSel = document.getElementById('inp-wekker-uur');
  const minSel = document.getElementById('inp-wekker-min');
  const wekkerSaveBtn = document.getElementById('btn-wekker-save');

  function daysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function syncDagOptions(year, month) {
    const maxDays = daysInMonth(year, month);
    const prevVal = dagSel.value;
    if (dagSel.options.length !== maxDays) {
      dagSel.innerHTML = '';
      for (let d = 1; d <= maxDays; d++) {
        const o = document.createElement('option');
        o.value = String(d).padStart(2, '0');
        o.textContent = d;
        dagSel.appendChild(o);
      }
    }
    if (prevVal) {
      const clamped = Math.min(parseInt(prevVal, 10) || 1, maxDays);
      dagSel.value = String(clamped).padStart(2, '0');
    }
  }

  const curYr = new Date().getFullYear();
  [curYr, curYr + 1].forEach(y => {
    const o = document.createElement('option');
    o.value = String(y);
    o.textContent = y;
    jaarSel.appendChild(o);
  });
  syncDagOptions(curYr, new Date().getMonth() + 1);

  for (let h = 0; h < 24; h++) {
    const o = document.createElement('option');
    o.value = String(h).padStart(2, '0');
    o.textContent = o.value;
    uurSel.appendChild(o);
  }
  for (let m = 0; m < 60; m++) {
    const o = document.createElement('option');
    o.value = String(m).padStart(2, '0');
    o.textContent = o.value;
    minSel.appendChild(o);
  }

  let latestMap = {};
  let wekkerLockUntil = 0;
  let wekkerDirty = false;
  let wekkerSaving = false;
  const WEKKER_DATE_KEY = 'wekker_target_date';
  const DAYS_SHORT_NL = ['Zo', 'Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za'];
  const MONTHS_SHORT_NL = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

  function setWekkerTitleStyle(isOn) {
    const titleEl = document.getElementById('wekker-card-title');
    if (titleEl) {
      titleEl.style.background = isOn ? 'rgba(239, 68, 68, 0.16)' : '';
      titleEl.style.border = isOn ? '1px solid rgba(239, 68, 68, 0.6)' : '';
      titleEl.style.borderRadius = isOn ? '8px' : '';
      titleEl.style.padding = isOn ? '6px 10px' : '';
    }
  }

  function updateWekkerInfo(targetDate, hm, suffix = '') {
    const el = document.getElementById('wekker-title-info');
    const isOn = latestMap['input_boolean.wekker']?.state === 'on';
    setWekkerTitleStyle(isOn);
    if (el) {
      el.style.display = isOn ? 'inline-block' : 'none';
      const mainTxt = `${DAYS_SHORT_NL[targetDate.getDay()]} ${targetDate.getDate()} ${MONTHS_SHORT_NL[targetDate.getMonth()]} ${hm}`;
      const subTxt = suffix.trim();
      el.innerHTML = subTxt ? `${mainTxt}<br>${subTxt}` : mainTxt;
    }
  }

  function getNextWekkerTarget(hh, mm) {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    if (target <= now) target.setDate(target.getDate() + 1);
    return target;
  }

  function setWekkerDirty(dirty) {
    wekkerDirty = dirty;
    if (wekkerSaveBtn) {
      wekkerSaveBtn.textContent = dirty ? '💾 Opslaan*' : '💾 Opslaan';
      wekkerSaveBtn.style.borderColor = dirty ? 'var(--info)' : '';
    }
  }

  function onWekkerSelectChange() {
    const y = parseInt(jaarSel.value, 10) || curYr;
    const m = parseInt(maandSel.value, 10) || 1;
    syncDagOptions(y, m);
    const d = parseInt(dagSel.value, 10) || 1;
    const hh = parseInt(uurSel.value, 10) || 0;
    const mm = parseInt(minSel.value, 10) || 0;
    const hm = `${uurSel.value}:${minSel.value}`;
    setWekkerDirty(true);
    updateWekkerInfo(new Date(y, m - 1, d, hh, mm, 0), hm, ' (niet opgeslagen)');
  }

  async function saveWekkerTijd() {
    if (wekkerSaving) return;
    wekkerSaving = true;
    wekkerLockUntil = Date.now() + 5000;
    if (wekkerSaveBtn) {
      wekkerSaveBtn.disabled = true;
      wekkerSaveBtn.textContent = '⏳ Opslaan...';
    }
    const yyyy = jaarSel.value;
    const mo = maandSel.value;
    const da = dagSel.value;
    const hm = `${uurSel.value}:${minSel.value}`;
    const target = new Date(parseInt(yyyy, 10), parseInt(mo, 10) - 1, parseInt(da, 10), parseInt(uurSel.value, 10), parseInt(minSel.value, 10), 0);

    const hasDate = latestMap['input_datetime.tijd_alarm']?.attributes?.has_date === true;
    const payload = hasDate
      ? { entity_id: 'input_datetime.tijd_alarm', datetime: `${yyyy}-${mo}-${da} ${hm}:00` }
      : { entity_id: 'input_datetime.tijd_alarm', time: `${hm}:00` };
    const token = getAuthToken();
    try {
      const res = await fetch(`${HA_URL}/api/services/input_datetime/set_datetime`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        setWekkerDirty(true);
      } else {
        if (hasDate) {
          localStorage.removeItem(WEKKER_DATE_KEY);
        } else {
          localStorage.setItem(WEKKER_DATE_KEY, `${yyyy}-${mo}-${da}`);
        }
        setWekkerDirty(false);
        wekkerLockUntil = Date.now() + 2000;
        updateWekkerInfo(target, hm, ' ✅ Opgeslagen');
        setTimeout(refresh, 400);
      }
    } catch (e) {
      setWekkerDirty(true);
    } finally {
      wekkerSaving = false;
      if (wekkerSaveBtn) {
        wekkerSaveBtn.disabled = false;
        if (!wekkerDirty) wekkerSaveBtn.textContent = '💾 Opslaan';
      }
    }
  }

  [dagSel, maandSel, jaarSel, uurSel, minSel].forEach(el => el.addEventListener('change', onWekkerSelectChange));
  if (wekkerSaveBtn) wekkerSaveBtn.addEventListener('click', saveWekkerTijd);

  function setBtn(id, state, onCls = 'on-ok', onText = 'AAN', offText = 'UIT') {
    const el = document.getElementById(id);
    if (!el) return;
    const isOn = state === 'on';
    el.classList.remove('on-ok', 'on-alert', 'on-info');
    if (isOn) el.classList.add(onCls);
    const badge = el.querySelector('.btn-badge');
    if (badge) badge.textContent = isOn ? onText : offText;
  }

  async function refresh() {
    const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
    try {
      const list = await fetchAllStates();
      const map = {};
      list.forEach(x => { if (x && x.entity_id) map[x.entity_id] = x; });
      latestMap = map;
      const get = id => map[id]?.state ?? null;

      pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
      document.getElementById('status-sub').textContent = 'Huishouden & apparaten actief';

      // Top Badges
      const inet = get('binary_sensor.internet_verbinding') === 'on';
      const badges = [
        { lbl: `Bart: ${get('device_tracker.bart_iphone') ?? '—'}`, cls: get('device_tracker.bart_iphone') === 'home' ? 'ok' : '' },
        { lbl: `Linda: ${get('device_tracker.linda') ?? '—'}`, cls: get('device_tracker.linda') === 'home' ? 'ok' : '' },
        { lbl: `🔋 Batterij: ${get('sensor.adj0b1302u_state_of_charge') ?? '—'}%`, cls: 'ok' },
        { lbl: `⚡ Net: ${Math.round(parseFloat(get('sensor.electriciteit_netverbruik_nu')) || 0)} W`, cls: 'warn' },
        { lbl: `🌐 Internet: ${inet ? 'Online' : 'Offline'}`, cls: inet ? 'ok' : 'alert' }
      ];
      document.getElementById('badges-bar').innerHTML = badges.map(b => `<span class="badge-pill ${b.cls}">${b.lbl}</span>`).join('');

      // Binnenkort uit assets/kalender.csv (binnen threshold)
      const annivEl = document.getElementById('anniv-banner');
      try {
        const csvRes = await fetch(`assets/kalender.csv?t=${Date.now()}`, { cache: 'no-store' });
        if (csvRes.ok) {
          const csvText = await csvRes.text();
          const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() !== '');
          let upcoming = [];
          if (lines.length >= 2) {
            const sep = (lines[0].split(';').length >= lines[0].split(',').length && lines[0].includes(';')) ? ';' : ',';
            const parseL = (ln) => {
              const out = []; let cur = '', q = false;
              for (let i = 0; i < ln.length; i++) {
                const c = ln[i];
                if (c === '"') { if (q && ln[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
                else if (c === sep && !q) { out.push(cur.trim()); cur = ''; }
                else cur += c;
              }
              out.push(cur.trim()); return out;
            };
            const hdr = parseL(lines[0]).map(h => h.toLowerCase());
            const now = new Date();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const easter = (yr) => {
              const a = yr % 19, b = Math.floor(yr / 100), c = yr % 100, d = Math.floor(b / 4), e = b % 4;
              const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
              const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
              const m = Math.floor((a + 11 * h + 22 * l) / 451);
              return new Date(yr, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
            };
            const moMap = { januari: 1, februari: 2, maart: 3, april: 4, mei: 5, juni: 6, juli: 7, augustus: 8, september: 9, oktober: 10, november: 11, december: 12 };
            const dyMap = { zondag: 0, maandag: 1, dinsdag: 2, woensdag: 3, donderdag: 4, vrijdag: 5, zaterdag: 6 };
            const resolvePat = (raw, yr) => {
              const s = raw.trim().toLowerCase();
              const rm = s.match(/^(pasen|kerstmis|nieuwjaar|sinterklaas)([+-]\d+)?$/);
              if (rm) {
                const off = rm[2] ? parseInt(rm[2], 10) : 0;
                const base = rm[1] === 'pasen' ? easter(yr) : rm[1] === 'kerstmis' ? new Date(yr, 11, 25) : rm[1] === 'nieuwjaar' ? new Date(yr, 0, 1) : new Date(yr, 11, 6);
                return new Date(base.getFullYear(), base.getMonth(), base.getDate() + off);
              }
              const nm = s.match(/^([a-z]+)-([a-z]+)-([1-4])$/);
              if (nm && moMap[nm[1]] && dyMap[nm[2]] !== undefined) {
                const mo = moMap[nm[1]] - 1, wd = dyMap[nm[2]], n = parseInt(nm[3], 10);
                const first = new Date(yr, mo, 1);
                return new Date(yr, mo, 1 + ((wd - first.getDay() + 7) % 7) + (n - 1) * 7);
              }
              return null;
            };
            for (let i = 1; i < lines.length; i++) {
              const vals = parseL(lines[i]);
              const r = {}; hdr.forEach((h, idx) => r[h] = vals[idx] ?? '');
              const name = (r.naam || r.name || '').trim();
              const rawD = (r.datum || r.date || '').trim().split('T')[0];
              if (!name || !rawD) continue;
              const tRaw = (r.type || 'speciaal').toLowerCase();
              let target = resolvePat(rawD, today.getFullYear());
              let y = 1900, rec = true;
              if (target) {
                if (target < today) target = resolvePat(rawD, today.getFullYear() + 1);
              } else {
                let m = rawD.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/) || rawD.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
                let mo = 1, da = 1;
                if (m && m[1].length === 4) { y = +m[1]; mo = +m[2]; da = +m[3]; }
                else if (m) { da = +m[1]; mo = +m[2]; y = +m[3]; }
                else { const m2 = rawD.match(/^(\d{1,2})[-/](\d{1,2})$/); if (!m2) continue; mo = +m2[1]; da = +m2[2]; }
                rec = !['eenmalig', 'eenmalig event', 'onetime', 'one-time', 'event'].includes(tRaw) && !['false', 'nee', 'no', '0'].includes(String(r.herhalend ?? '').toLowerCase());
                target = rec ? new Date(today.getFullYear(), mo - 1, da) : new Date(y, mo - 1, da);
                if (rec && target < today) target = new Date(today.getFullYear() + 1, mo - 1, da);
              }
              const days = Math.round((target - today) / 86400000);
              const thr = parseInt(r.threshold ?? r.drempel ?? '7', 10);
              const limit = isNaN(thr) ? 7 : thr;
              if (days >= 0 && days <= limit) {
                const yrs = y > 1901 ? (target.getFullYear() - y) : null;
                const ico = (r.icoon || '').trim() || (days === 0 ? '🎉' : tRaw === 'verjaardag' ? '🎂' : tRaw === 'huwelijk' ? '💍' : rec ? '⭐' : '📅');
                const evType = ['verjaardag', 'birthday'].includes(tRaw) ? 'verjaardag' : ['huwelijk', 'huwelijksverjaardag', 'wedding'].includes(tRaw) ? 'huwelijk' : rec ? 'speciaal' : 'eenmalig';
                upcoming.push({ name, days, yrs, ico, evType, note: (r.notitie || '').trim() });
              }
            }
            upcoming.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
          }
          if (upcoming.length > 0) {
            const typeStyles = {
              huwelijk: 'background:rgba(245,158,11,0.14);border:1px solid #d97706;',
              verjaardag: 'background:rgba(148,163,184,0.16);border:1px solid #64748b;',
              speciaal: 'background:rgba(34,197,94,0.14);border:1px solid #16a34a;',
              eenmalig: 'background:rgba(56,189,248,0.14);border:1px solid #0284c7;'
            };
            annivEl.style.display = 'block';
            annivEl.innerHTML = upcoming.map(a => {
              const when = a.days === 0 ? 'vandaag!' : a.days === 1 ? 'morgen' : a.days === 2 ? 'overmorgen' : `over ${a.days} d`;
              const col = a.days === 0 ? 'var(--alert, #ef4444)' : a.days <= 2 ? 'var(--warn, #f59e0b)' : 'var(--info, #38bdf8)';
              const extra = a.yrs !== null && a.yrs > 0 ? ` (${a.yrs}j)` : (a.note ? ` · ${a.note}` : '');
              const st = typeStyles[a.evType] || typeStyles.speciaal;
              return `<span style="display:inline-flex;align-items:center;gap:4px;margin:2px 6px 2px 0;padding:2px 8px;border-radius:999px;white-space:nowrap;${st}">${a.ico} <strong>${a.name}</strong><span style="opacity:.8;font-size:.88em;">${extra}</span> <span style="color:${col};font-weight:700;">${when}</span></span>`;
            }).join('');
          } else {
            annivEl.style.display = 'none';
          }
        }
      } catch (e) { annivEl.style.display = 'none'; }

      // Alarm / Actieve zone
      const zone = get('input_text.actieve_zone');
      const alarmCard = document.getElementById('alarm-card');
      if (zone && zone !== 'Geen melding' && zone !== 'unknown') {
        alarmCard.style.display = 'block';
        const isAlarm = get('input_boolean.alarm') === 'on';
        alarmCard.className = `card clickable tile ${isAlarm ? 'c-alert' : 'c-warn'}`;
        document.getElementById('alarm-zone-txt').textContent = zone;
        document.getElementById('alarm-state-txt').textContent = isAlarm ? 'ALARM STATUS ACTIEF' : 'Systeemstatus: Normaal';
      } else {
        alarmCard.style.display = 'none';
      }

      // TV Pauze
      const tvScript = get('script.tvpauze');
      const tvCard = document.getElementById('tv-pauze-card');
      if (tvScript && tvScript !== 'off') {
        tvCard.style.display = 'block';
        document.getElementById('tv-timer-val').textContent = get('timer.tv_pauze') || '00:00';
        const isOff = get('input_boolean.tv_pauze') === 'off';
        document.getElementById('tv-pauze-lbl').textContent = isOff ? 'START PAUZE' : 'STOP PAUZE';
        document.getElementById('tv-pauze-btn').className = `tile clickable ${isOff ? '' : 'c-alert'}`;
      } else {
        tvCard.style.display = 'none';
      }

      // Afval
      const wastes = [
        { name: 'RA', ent: 'sensor.afvalophaling_ra', cls: 'c-warn' },
        { name: 'GFT', ent: 'sensor.afvalophaling_gft', cls: 'c-ok' },
        { name: 'Papier', ent: 'sensor.afvalophaling_papier', cls: 'c-warn' },
        { name: 'PMD', ent: 'sensor.afvalophaling_pmd', cls: 'c-info' }
      ];
      const renderCont = (id, tileId, val, whenLabel) => {
        const el = document.getElementById(id);
        if (val && val.startsWith('/')) el.innerHTML = `<img class="waste-img" src="${HA_URL}${val}" alt="Container">`;
        else el.textContent = val || '—';
        const tile = document.getElementById(tileId);
        if (tile) {
          tile.classList.remove('c-warn', 'c-ok', 'c-info');
          const upper = String(val || '').toUpperCase();
          const isNone = !val || upper === 'GEEN' || upper === 'N/A' || upper.includes('GEEN');
          if (!isNone) {
            const match = wastes.find(w => get(w.ent) === whenLabel);
            if (match) tile.classList.add(match.cls);
          }
        }
      };
      renderCont('cont-today', 'cont-today-tile', get('sensor.container_vandaag'), 'Vandaag');
      renderCont('cont-tomorrow', 'cont-tomorrow-tile', get('sensor.container_morgen'), 'Morgen');

      document.getElementById('waste-grid').innerHTML = wastes.map(w => {
        const st = get(w.ent) || '—';
        const soon = ['Vandaag', 'Morgen', 'Overmorgen'].includes(st) || st.includes('Binnen');
        return `<div class="tile ${soon ? w.cls : ''}"><div class="tile-label">${w.name}</div><div class="tile-val">${st}</div></div>`;
      }).join('');

      const nlVac = (v, isMop = false) => {
        if (!v || v === 'unknown' || v === 'unavailable') return '—';
        const k = String(v).toLowerCase().trim();
        if (k === 'not_installed') return isMop ? 'UIT' : 'Ontbreekt';
        const dict = {
          installed: 'OK', charging: 'Laden', charge_completed: 'Vol', not_charging: 'Niet laden',
          docked: 'In dok', idle: 'Stand-by', cleaning: 'Bezig', sweeping: 'Stofzuigen',
          mopping: 'Dweilen', sweeping_and_mopping: 'Zuigen & dweilen', paused: 'Gepauzeerd',
          returning: 'Naar dok', returning_home: 'Naar dok', error: 'Fout', stuck: 'Vastgelopen',
          normal: 'OK', sufficient: 'OK', ok: 'OK', low: 'Laag', empty: 'Leeg', full: 'Vol',
          need_clean: 'Reinigen', washing: 'Wassen', drying: 'Drogen', self_clean: 'Zelfreiniging'
        };
        return dict[k] || k.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
      };

      // Roomba (Dusty)
      const rStatusRaw = get('sensor.roomba_status') || '—';
      const rStatus = nlVac(rStatusRaw);
      document.getElementById('roomba-status').textContent = rStatus;
      const accu = parseFloat(get('sensor.roomba_accu')) || 0;
      const accuCls = accu < 30 ? 'c-alert' : (accu < 90 ? 'c-warn' : 'c-ok');
      const rStShortEl = document.getElementById('roomba-st-short');
      rStShortEl.textContent = accu > 89 ? 'Klaar' : rStatus;
      const rStTile = rStShortEl.closest('.tile');
      if (rStTile) rStTile.className = `tile tile-sm ${accuCls}`;
      document.getElementById('roomba-accu').textContent = `${Math.round(accu)}%`;
      document.getElementById('roomba-accu-tile').className = `tile tile-sm ${accuCls}`;
      const binIn = get('binary_sensor.roomba_afvalbak_aanwezig') === 'on';
      document.getElementById('roomba-bin').textContent = binIn ? 'OK' : 'Mis';
      document.getElementById('roomba-bin-tile').className = `tile tile-sm ${binIn ? 'c-ok' : 'c-alert'}`;
      const binFull = get('binary_sensor.roomba_afvalbak_vol') === 'on';
      document.getElementById('roomba-full').textContent = binFull ? 'Vol' : 'OK';
      document.getElementById('roomba-full-tile').className = `tile tile-sm ${binFull ? 'c-alert' : 'c-ok'}`;

      // Mobby (Dreame)
      const mStatus = nlVac(get('sensor.mobby_status') || get('vacuum.mobby'));
      document.getElementById('mobby-status').textContent = mStatus;
      const mBatt = parseFloat(get('sensor.mobby_battery_level')) || 0;
      const mBattCls = mBatt < 30 ? 'c-alert' : (mBatt < 90 ? 'c-warn' : 'c-ok');
      document.getElementById('mobby-batt').textContent = `${Math.round(mBatt)}%`;
      document.getElementById('mobby-batt-tile').className = `tile tile-sm ${mBattCls}`;
      const mChargeRaw = get('sensor.mobby_charging_status') || '';
      const mChargeNorm = mChargeRaw.toLowerCase().replace(/_/g, ' ').trim();
      const mCharge = (mChargeNorm === 'charging complete' || mChargeNorm === 'charging completed') ? 'Klaar' : nlVac(mChargeRaw);
      const mChargeEl = document.getElementById('mobby-charge');
      mChargeEl.textContent = mCharge;
      const mChargeTile = mChargeEl.closest('.tile');
      if (mChargeTile) mChargeTile.className = `tile tile-sm ${mCharge === 'Klaar' ? 'c-ok' : mBattCls}`;
      document.getElementById('mobby-clean-w').textContent = nlVac(get('sensor.mobby_clean_water_tank_status'));
      document.getElementById('mobby-dirty-w').textContent = nlVac(get('sensor.mobby_dirty_water_tank_status'));
      document.getElementById('mobby-bag').textContent = nlVac(get('sensor.mobby_dust_bag_status'));
      document.getElementById('mobby-mop').textContent = nlVac(get('sensor.mobby_mop_pad'), true);

      // Stofzuiger Alarmen / Meldingen (alleen tonen indien actief, klikbaar om te sluiten)
      const vacAlerts = [];
      if (get('binary_sensor.mobby_problem') === 'on') vacAlerts.push('Mobby: Probleem gedetecteerd');
      const mErr = get('sensor.mobby_error');
      if (mErr && !['no_error', 'none', 'unknown', 'unavailable', '—'].includes(mErr.toLowerCase())) vacAlerts.push(`Mobby fout: ${mErr}`);
      const mLowW = get('sensor.mobby_low_water_warning');
      if (mLowW && !['no_warning', 'none', 'normal', 'off', 'unknown', 'unavailable', '—'].includes(mLowW.toLowerCase())) vacAlerts.push(`Mobby water: ${mLowW}`);
      if (binFull) vacAlerts.push('Dusty: Afvalbak is vol');
      if (!binIn && get('binary_sensor.roomba_afvalbak_aanwezig') !== null) vacAlerts.push('Dusty: Afvalbak ontbreekt');
      if (rStatus.toLowerCase().includes('error') || rStatus.toLowerCase().includes('stuck')) vacAlerts.push(`Dusty: ${rStatus}`);

      const alertBox = document.getElementById('vac-alert-box');
      const alertKey = vacAlerts.join('|');
      if (vacAlerts.length > 0 && window._dismissedVacAlert !== alertKey) {
        alertBox.style.display = 'block';
        alertBox.innerHTML = `<strong>⚠️ Melding (klik om te sluiten):</strong><br>${vacAlerts.join('<br>')}`;
        alertBox.onclick = () => { window._dismissedVacAlert = alertKey; alertBox.style.display = 'none'; };
      } else if (vacAlerts.length === 0) {
        window._dismissedVacAlert = null;
        alertBox.style.display = 'none';
      }

      // Voordeur
      const doorOpen = get('binary_sensor.front_door') === 'on';
      document.getElementById('door-open').textContent = doorOpen ? 'Open' : 'Dicht';
      document.getElementById('door-open-tile').className = `tile ${doorOpen ? 'c-alert' : 'c-ok'}`;
      currentLockState = get('lock.front_door') || 'locked';
      const unlocked = currentLockState === 'unlocked';
      document.getElementById('door-lock').textContent = unlocked ? 'Open' : 'Vast';
      document.getElementById('door-lock-tile').className = `tile clickable ${unlocked ? 'c-alert' : 'c-ok'}`;
      const dBatt = parseFloat(get('sensor.front_door_batterij')) || 0;
      document.getElementById('door-batt').textContent = `${Math.round(dBatt)}%`;
      document.getElementById('door-batt-tile').className = `tile ${dBatt > 70 ? 'c-ok' : dBatt > 25 ? 'c-warn' : 'c-alert'}`;
      const battBadge = document.getElementById('door-batt-badge');
      const isLowBatt = get('binary_sensor.front_door_batterij') === 'on';
      battBadge.textContent = isLowBatt ? '⚠️ Laag' : 'OK';
      battBadge.style.color = isLowBatt ? 'var(--alert)' : 'var(--ok)';

      // Temperatuur
      document.getElementById('temp-out').textContent = `Buiten: ${parseFloat(get('sensor.living_climatecontrol_outdoor_temperature') || 0).toFixed(1)}°C`;
      const temps = [
        { name: 'Leven', val: parseFloat(get('sensor.woonkamer_temp')), hi: 25, w: 23, lo: 19.5 },
        { name: 'Slapen', val: parseFloat(get('sensor.slaapkamer_temp')), hi: 25, w: 23, lo: 10 },
        { name: 'Werken', val: parseFloat(get('sensor.bureau_temp')), hi: 26, w: 23, lo: 18 }
      ];
      document.getElementById('temp-grid').innerHTML = temps.map(t => {
        const c = isNaN(t.val) ? null : t.val.toFixed(1);
        const cls = c === null ? '' : t.val > t.hi ? 'c-alert' : t.val > t.w ? 'c-warn' : t.val < t.lo ? 'c-info' : 'c-ok';
        return `<div class="tile ${cls}"><div class="tile-label">${t.name}</div><div class="tile-val">${c ?? '—'}°C</div></div>`;
      }).join('');

      // Elektriciteit & Energie Vandaag
      document.getElementById('el-house').textContent = `${Math.round(parseFloat(get('sensor.huisverbruik_totaal')) || 0)} W`;
      document.getElementById('el-pv').textContent = `${Math.round(parseFloat(get('sensor.adj0b1302u_pv_all_power')) || 0)} W`;
      const pNet = parseFloat(get('sensor.p1_meter_power')) || 0;
      document.getElementById('el-net').textContent = `${Math.round(pNet)} W`;
      document.getElementById('el-net-tile').className = `tile ha-history-clickable ${pNet <= 0 ? 'c-ok' : pNet <= 600 ? 'c-warn' : 'c-alert'}`;
      document.getElementById('el-peak').textContent = `${parseFloat(get('sensor.p1_meter_peak_demand_current_month') || 0).toFixed(2)} kW`;
      document.getElementById('el-batt-soc').textContent = `${Math.round(parseFloat(get('sensor.adj0b1302u_state_of_charge')) || 0)}%`;
      document.getElementById('el-batt-stat').textContent = get('sensor.batterij_status') || '—';

      const elecToday = parseFloat(get('sensor.electriciteit_vandaag') || 0);
      const gasToday = parseFloat(get('sensor.gasverbruik_vandaag') || 0);
      const injToday = parseFloat(get('sensor.injectie_vandaag') || 0);

      document.getElementById('en-elec').textContent = elecToday.toFixed(2);
      document.getElementById('en-gas').textContent = gasToday.toFixed(2);
      document.getElementById('en-inj').textContent = injToday.toFixed(2);

      const elecCostRate = parseFloat(get('input_number.elektriciteit_kost_gemiddeld') || 0);
      const gasCostRate = parseFloat(get('input_number.gas_kost_gemiddeld') || 0);
      const injCostRate = parseFloat(get('input_number.elektriciteit_injectie_gemiddeld') || 0);

      const elecCost = elecToday * elecCostRate;
      const gasCost = gasToday * gasCostRate;
      const injCost = injToday * injCostRate;
      document.getElementById('en-elec-cost').textContent = `(€ ${elecCost.toFixed(1)})`;
      document.getElementById('en-gas-cost').textContent = `(€ ${gasCost.toFixed(1)})`;
      document.getElementById('en-inj-cost').textContent = `(€ ${injCost.toFixed(1)})`;
      const totalCostEl = document.getElementById('en-total-cost');
      if (totalCostEl) totalCostEl.textContent = `€ ${(elecCost + gasCost - injCost).toFixed(2)}`;

      const hubState = get('media_player.hub_max') || 'off';
      const hubActive = !['off', 'unavailable', 'unknown', 'standby'].includes(hubState);
      const ttfVal = get('input_number.garage_luminus_ttf_dahw');
      const ttfDisplay = ttfVal && !isNaN(parseFloat(ttfVal)) ? parseFloat(ttfVal).toFixed(2) : '—';
      const now = new Date();
      const isQuarterStart = [0, 3, 6, 9].includes(now.getMonth()) && now.getDate() <= 7;
      const castEl = document.getElementById('cast-hub-actions');
      if (castEl) {
        castEl.innerHTML = `
          <button class="vac-btn" onclick="callService('dash_cast','load_url',{entity_id:'media_player.hub_max',url:'${HA_URL}/local/dashboards/dash-cast-hub.html?token='+encodeURIComponent(getAuthToken()||''),force:true})">⚡ Cast Energie Panel</button>
          ${hubActive ? `<button class="vac-btn" style="border-color:rgba(239,68,68,0.45);color:var(--alert);" onclick="callService('media_player','turn_off',{entity_id:'media_player.hub_max'})">⏹ Stop Cast</button>` : ''}
          <button class="vac-btn ha-history-clickable" data-entity-id="input_number.garage_luminus_ttf_dahw" style="margin-left:auto;" title="Klik om Index Parameter aan te passen in Home Assistant">📊 Index Parameter: ${ttfDisplay} ✏️</button>
          ${isQuarterStart ? `<a href="https://www.luminus.be/nl/prive/energie/indexatieparameters/" target="_blank" rel="noopener" class="vac-btn" style="border-color:rgba(245,158,11,0.6);color:var(--warn,#f59e0b);text-decoration:none;">⚠️ Kwartaalstart: update TTFDAHW ↗</a>` : ''}
        `;
      }

      // Wekker
      const wekkerActive = get('input_boolean.wekker') === 'on';
      setBtn('btn-wekker', get('input_boolean.wekker'));
      setWekkerTitleStyle(wekkerActive);
      const wekkerTitleInfo = document.getElementById('wekker-title-info');
      if (wekkerTitleInfo && !wekkerActive) {
        wekkerTitleInfo.style.display = 'none';
      }
      setBtn('btn-wekker-aank', get('input_boolean.wekker_aankondiging'));
      setBtn('btn-wekker-licht', get('input_boolean.wekker_licht'));

      const sel = document.getElementById('sel-wekkerkeuze');
      const opts = map['input_select.wekkerkeuze']?.attributes?.options || [];
      if (opts.length && sel.options.length !== opts.length) {
        sel.innerHTML = opts.map(o => `<option value="${o}">${o}</option>`).join('');
      }
      if (get('input_select.wekkerkeuze')) sel.value = get('input_select.wekkerkeuze');

      const tVal = get('input_datetime.tijd_alarm');
      const tMatch = tVal && tVal.match(/(\d{2}):(\d{2})/);
      if (tMatch && !wekkerDirty && !wekkerSaving && Date.now() > wekkerLockUntil && ![dagSel, maandSel, jaarSel, uurSel, minSel].includes(document.activeElement)) {
        uurSel.value = tMatch[1];
        minSel.value = tMatch[2];
        const dtMatch = tVal.match(/^(\d{4})-(\d{2})-(\d{2})/);
        let target;
        if (dtMatch) {
          target = new Date(+dtMatch[1], +dtMatch[2] - 1, +dtMatch[3], +tMatch[1], +tMatch[2], 0);
        } else {
          const savedDate = localStorage.getItem(WEKKER_DATE_KEY);
          const sMatch = savedDate && savedDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          target = sMatch
            ? new Date(+sMatch[1], +sMatch[2] - 1, +sMatch[3], +tMatch[1], +tMatch[2], 0)
            : getNextWekkerTarget(+tMatch[1], +tMatch[2]);
        }
        const tYear = target.getFullYear();
        const tMonth = target.getMonth() + 1;
        syncDagOptions(tYear, tMonth);
        jaarSel.value = String(tYear);
        maandSel.value = String(tMonth).padStart(2, '0');
        dagSel.value = String(target.getDate()).padStart(2, '0');
        updateWekkerInfo(target, `${tMatch[1]}:${tMatch[2]}`);
      }
    } catch (e) {
      pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
      document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
    }
  }
  refresh();
  setInterval(refresh, 3000);

  // ── Camera & Mobby Kaart Overlay ──
  let camTimer = null, camEntity = null, camBlobUrl = null;
  const CAM_PIN_KEY = 'hass_cam_pin';

  function openCamModal(entityId, title, requirePin) {
    camEntity = entityId;
    document.getElementById('cam-title').textContent = title;
    document.getElementById('cam-modal').classList.add('open');

    if (requirePin && sessionStorage.getItem('cam_unlocked') !== '1') {
      const savedPin = localStorage.getItem(CAM_PIN_KEY);
      document.getElementById('cam-pin-msg').textContent = savedPin
        ? 'Voer je pincode in om de camera te bekijken:'
        : 'Kies eenmalig een pincode voor de camera:';
      document.getElementById('cam-pin-err').style.display = 'none';
      document.getElementById('cam-pin-input').value = '';
      document.getElementById('cam-pin-wrap').style.display = 'block';
      document.getElementById('cam-img-wrap').style.display = 'none';
    } else {
      startCamStream();
    }
  }

  document.getElementById('cam-pin-btn').addEventListener('click', () => {
    const val = document.getElementById('cam-pin-input').value.trim();
    if (!val) return;
    const saved = localStorage.getItem(CAM_PIN_KEY);
    if (!saved) {
      localStorage.setItem(CAM_PIN_KEY, val);
    } else if (val !== saved) {
      const err = document.getElementById('cam-pin-err');
      err.textContent = 'Onjuiste pincode';
      err.style.display = 'block';
      return;
    }
    sessionStorage.setItem('cam_unlocked', '1');
    startCamStream();
  });

  function startCamStream() {
    document.getElementById('cam-pin-wrap').style.display = 'none';
    document.getElementById('cam-img-wrap').style.display = 'block';
    loadCamFrame();
    clearInterval(camTimer);
    camTimer = setInterval(loadCamFrame, 2500);
  }

  async function loadCamFrame() {
    if (!camEntity) return;
    const token = getAuthToken();
    if (!token) return;
    try {
      const res = await fetch(`${HA_URL}/api/camera_proxy/${camEntity}?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (camBlobUrl) URL.revokeObjectURL(camBlobUrl);
      camBlobUrl = URL.createObjectURL(blob);
      document.getElementById('cam-img').src = camBlobUrl;
      document.getElementById('cam-status').textContent = `Live bijgewerkt: ${new Date().toLocaleTimeString('nl-BE')}`;
    } catch (e) {
      document.getElementById('cam-status').textContent = `Fout bij laden: ${e.message}`;
    }
  }

  function closeCamModal() {
    clearInterval(camTimer);
    camTimer = null;
    camEntity = null;
    if (camBlobUrl) { URL.revokeObjectURL(camBlobUrl); camBlobUrl = null; }
    document.getElementById('cam-modal').classList.remove('open');
  }

// Herbruikbare handler: open Home Assistant more-info popup zonder page refresh (via hass-more-info event)
document.addEventListener('click', (e) => {
  const el = e.target.closest('.ha-history-clickable[data-entity-id]');
  if (!el) return;
  e.preventDefault();
  e.stopPropagation();
  const entityId = el.getAttribute('data-entity-id');
  if (!entityId) return;

  let haMain = null;
  try {
    haMain = window.parent?.document?.querySelector('home-assistant') || window.top?.document?.querySelector('home-assistant');
  } catch (_) {}

  if (haMain) {
    haMain.dispatchEvent(new CustomEvent('hass-more-info', {
      bubbles: true,
      composed: true,
      detail: { entityId }
    }));
  } else {
    window.open(`${HA_URL}/?more-info-entity-id=${encodeURIComponent(entityId)}`, '_blank', 'noopener');
  }
});
