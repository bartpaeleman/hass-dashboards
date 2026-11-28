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
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dash-verwarming.html.`);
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

  const ROOMS = [
    { name: 'Woonkamer',   climate: 'climate.woonkamer',   temp: 'sensor.woonkamer_temp',   hum: 'sensor.woonkamer_vochtigheid',   heat: 'sensor.woonkamer_verwarming',   ovl: 'sensor.woonkamer_overlay',   win: 'binary_sensor.woonkamer_venster',   bat: 'sensor.tado_batterij_thermostaat', boost: 'button.woonkamer_boost',   sboost: 'button.woonkamer_slimme_boost',   lock: 'switch.woonkamer_kinderslot' },
    { name: 'Badkamer',    climate: 'climate.badkamer',    temp: 'sensor.badkamer_temp',    hum: 'sensor.badkamer_vochtigheid',    heat: 'sensor.badkamer_verwarming',    ovl: 'sensor.badkamer_overlay',    win: 'binary_sensor.badkamer_venster',    bat: 'sensor.tado_batterij_badkamer',    boost: 'button.badkamer_boost',    sboost: 'button.badkamer_slimme_boost',    lock: 'switch.badkamer_kinderslot' },
    { name: 'Bureau',      climate: 'climate.bureau',      temp: 'sensor.bureau_temp',      hum: 'sensor.bureau_vochtigheid',      heat: 'sensor.bureau_verwarming',      ovl: 'sensor.bureau_overlay',      win: 'binary_sensor.bureau_venster',      bat: 'sensor.tado_batterij_bureau',      boost: 'button.bureau_boost',      sboost: 'button.bureau_slimme_boost',      lock: 'switch.bureau_kinderslot' },
    { name: 'Gang',        climate: 'climate.gang',        temp: 'sensor.gang_temp',        hum: 'sensor.gang_vochtigheid',        heat: 'sensor.gang_verwarming',        ovl: 'sensor.gang_overlay',        win: 'binary_sensor.gang_venster',        bat: 'sensor.tado_batterij_gang',        boost: 'button.gang_boost',        sboost: 'button.gang_slimme_boost',        lock: 'switch.gang_kinderslot' },
    { name: 'Toilet',      climate: 'climate.toilet',      temp: 'sensor.toilet_temp',      hum: 'sensor.toilet_vochtigheid',      heat: 'sensor.toilet_verwarming',      ovl: 'sensor.toilet_overlay',      win: 'binary_sensor.toilet_venster',      bat: 'sensor.tado_batterij_toilet',      boost: 'button.toilet_boost',      sboost: 'button.toilet_slimme_boost',      lock: 'switch.toilet_kinderslot' },
    { name: 'Slaapkamer',  climate: 'climate.slaapkamer',  temp: 'sensor.slaapkamer_temp',  hum: 'sensor.slaapkamer_vochtigheid',  heat: 'sensor.slaapkamer_verwarming',  ovl: 'sensor.slaapkamer_overlay',  win: 'binary_sensor.slaapkamer_venster',  bat: 'sensor.tado_batterij_slaapkamer',  boost: 'button.slaapkamer_boost',  sboost: 'button.slaapkamer_slimme_boost',  lock: 'switch.slaapkamer_kinderslot' },
    { name: 'Kinderkamer', climate: 'climate.kinderkamer', temp: 'sensor.kinderkamer_temp', hum: 'sensor.kinderkamer_vochtigheid', heat: 'sensor.kinderkamer_verwarming', ovl: 'sensor.kinderkamer_overlay', win: 'binary_sensor.kinderkamer_venster', bat: 'sensor.tado_batterij_kinderkamer', boost: 'button.kinderkamer_boost', sboost: 'button.kinderkamer_slimme_boost', lock: 'switch.kinderkamer_kinderslot' },
    { name: 'Gastenkamer', climate: 'climate.gastenkamer', temp: 'sensor.gastenkamer_temp', hum: 'sensor.gastenkamer_vochtigheid', heat: 'sensor.gastenkamer_verwarming', ovl: 'sensor.gastenkamer_overlay', win: 'binary_sensor.gastenkamer_venster', bat: 'sensor.tado_batterij_gastenkamer', boost: 'button.gastenkamer_boost', sboost: 'button.gastenkamer_slimme_boost', lock: 'switch.gastenkamer_kinderslot' }
  ];

  async function refresh() {
    if (document.activeElement && document.activeElement.tagName === 'SELECT') return;
    const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
    try {
      const list = await fetchAllStates();
      const map = {};
      list.forEach(x => { if (x && x.entity_id) map[x.entity_id] = x; });
      const get = id => map[id]?.state ?? null;

      pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
      document.getElementById('status-sub').textContent = 'Tado verwarming actief';

      document.getElementById('thermo-grid').innerHTML = ROOMS.map(r => {
        const c = map[r.climate] || {};
        const attrs = c.attributes || {};
        const mode = attrs.hvac_mode || c.state || 'off';
        const action = attrs.hvac_action || 'idle';
        const isHeat = action === 'heating';
        const isOff = c.state === 'off' || mode === 'off';

        const curT = parseFloat(get(r.temp));
        const tgtT = parseFloat(attrs.temperature);
        const tgtStr = isOff || isNaN(tgtT) ? 'Uit' : `${tgtT.toFixed(1)}°C`;
        const nextDown = isNaN(tgtT) ? 19.5 : Math.max(5, Math.floor((tgtT - 0.001) * 2) / 2);
        const nextUp = isNaN(tgtT) ? 20.5 : Math.min(30, Math.ceil((tgtT + 0.001) * 2) / 2);

        const winOpen = get(r.win) === 'on';
        const ovl = get(r.ovl);
        const hasOvl = ovl && !['none', 'unavailable', 'unknown', 'None'].includes(ovl);
        const lockOn = get(r.lock) === 'on';

        const hum = get(r.hum);
        const heatPct = get(r.heat);
        const bat = get(r.bat);
        const batOk = bat && ['ok', 'normal', 'normaal', 'good', '100'].includes(bat.toLowerCase());
        const batBadge = bat && bat !== 'unavailable'
          ? `<span class="badge" style="color:${batOk ? 'var(--ok)' : 'var(--alert)'};" title="Batterij: ${bat}">${batOk ? '🔋' : '🪫'}</span>`
          : '';

        let badges = `<span class="badge ${isHeat ? 'heat' : ''}">${isHeat ? '● VERWARMT' : isOff ? 'UIT' : (mode === 'auto' && !hasOvl ? 'AUTO' : 'STAND-BY')}</span>`;
        if (winOpen) badges += `<span class="badge win">🪟 VENSTER</span>`;
        if (hasOvl && !isOff) badges += `<span class="badge">HANDMATIG</span>`;
        badges += batBadge;

        const tempOpts = [];
        if (isOff || isNaN(tgtT)) tempOpts.push(`<option value="" selected>Uit</option>`);
        for (let t = 50; t <= 300; t += 1) {
          const val = (t / 10).toFixed(1);
          const sel = !isOff && !isNaN(tgtT) && tgtT.toFixed(1) === val ? 'selected' : '';
          tempOpts.push(`<option value="${val}" ${sel}>${val}°C</option>`);
        }

        return `<div class="card ${isHeat ? 'heating' : ''}">
          <div class="card-head">
            <span class="room-name">${r.name}</span>
            <div class="badges">${badges}</div>
          </div>
          <div class="temp-row">
            <span class="cur-temp">${isNaN(curT) ? '—' : curT.toFixed(1)}°C</span>
            <div class="tgt-ctrl">
              <button class="step-btn" onclick="callService('climate','set_temperature',{entity_id:'${r.climate}',temperature:${nextDown}})">−</button>
              <select class="tgt-select" onchange="if(this.value) callService('climate','set_temperature',{entity_id:'${r.climate}',temperature:parseFloat(this.value)}); this.blur();" title="Kies doeltemperatuur per 0.1°C">${tempOpts.join('')}</select>
              <button class="step-btn" onclick="callService('climate','set_temperature',{entity_id:'${r.climate}',temperature:${nextUp}})">+</button>
            </div>
          </div>
          <div class="mode-row">
            <button class="mode-btn ${mode === 'heat' ? 'active-heat' : ''}" onclick="callService('climate','set_hvac_mode',{entity_id:'${r.climate}',hvac_mode:'heat'})">🔥 MAN</button>
            <button class="mode-btn ${mode === 'auto' ? 'active' : ''}" onclick="callService('climate','set_hvac_mode',{entity_id:'${r.climate}',hvac_mode:'auto'})">📅 AUTO</button>
            <button class="mode-btn ${isOff ? 'active' : ''}" onclick="callService('climate','set_hvac_mode',{entity_id:'${r.climate}',hvac_mode:'off'})">○ UIT</button>
          </div>
          <div class="stats-row">
            <div class="stat-box"><div class="stat-lbl">Vraag</div><div class="stat-val">${heatPct && heatPct !== 'unavailable' ? heatPct + '%' : '—'}</div></div>
            <div class="stat-box"><div class="stat-lbl">Vocht</div><div class="stat-val">${hum && hum !== 'unavailable' ? hum + '%' : '—'}</div></div>
            <div class="stat-box"><div class="stat-lbl">Batterij</div><div class="stat-val">${bat && bat !== 'unavailable' ? bat : '—'}</div></div>
            <div class="stat-box"><div class="stat-lbl">Venster</div><div class="stat-val">${winOpen ? 'Open' : 'Dicht'}</div></div>
          </div>
          <div class="actions-row">
            <button class="act-btn" onclick="callService('button','press',{entity_id:'${r.boost}'})">⚡ Boost</button>
            <button class="act-btn" onclick="callService('button','press',{entity_id:'${r.sboost}'})">🧠 Slim</button>
            <button class="act-btn ${lockOn ? 'lock-on' : ''}" onclick="callService('switch','toggle',{entity_id:'${r.lock}'})">${lockOn ? '🔒 Slot' : '🔓 Slot'}</button>
          </div>
        </div>`;
      }).join('');

      // Tado Hub
      const hubStats = [
        { lbl: 'API Gebruik', val: `${get('sensor.tado_ce_hub_api_gebruik') ?? '—'} / ${get('sensor.tado_ce_hub_api_limiet') ?? '—'}` },
        { lbl: 'API Status', val: get('sensor.tado_ce_hub_api_status') ?? '—' },
        { lbl: 'Zones', val: get('sensor.tado_ce_hub_zonetelling') ?? '—' },
        { lbl: 'Warm Water', val: get('sensor.warm_water_overlay') ?? '—' }
      ];
      document.getElementById('hub-grid').innerHTML = hubStats.map(s =>
        `<div class="stat-box"><div class="stat-lbl">${s.lbl}</div><div class="stat-val">${s.val}</div></div>`
      ).join('');
    } catch (e) {
      pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
      document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
    }
  }
  refresh();
  setInterval(refresh, 5000);
