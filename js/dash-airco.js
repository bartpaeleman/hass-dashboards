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
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dash-airco.html.`);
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
    setTimeout(refresh, 350);
  }

  const ROOMS = [
    { name: '🛋️ Living', climate: 'climate.living_airco', auto: 'input_boolean.auto_airco_living', min: 'input_number.airco_living_min', max: 'input_number.airco_living_max' },
    { name: '🍽️ Eetkamer', climate: 'climate.eetkamer_airco' },
    { name: '🛏️ Slaapkamer', climate: 'climate.slaapkamer_airco', auto: 'input_boolean.auto_airco_slaapkamer', min: 'input_number.airco_slaapkamer_min', max: 'input_number.airco_slaapkamer_max', fan: 'light.ventilator_slaapkamer' },
    { name: '💻 Bureau', climate: 'climate.bureau_airco', auto: 'input_boolean.auto_airco_bureau', min: 'input_number.airco_bureau_min', max: 'input_number.airco_bureau_max', fan: 'light.ventilator' }
  ];

  const MODE_NL = { cool: 'Koelen', heat: 'Verwarmen', heat_cool: 'Auto', dry: 'Drogen', fan_only: 'Ventilator', off: 'Uit' };

  async function refresh() {
    const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
    try {
      const list = await fetchAllStates();
      const map = {};
      list.forEach(x => { if (x && x.entity_id) map[x.entity_id] = x; });
      const get = id => map[id]?.state ?? null;

      pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
      document.getElementById('status-sub').textContent = 'Airco & klimaat actief';

      // Top chips
      const netW = parseFloat(get('sensor.net_afhankelijkheid')) || 0;
      const soc = get('sensor.adj0b1302u_state_of_charge') ?? '—';
      const autoCnt = ['input_boolean.auto_airco_living', 'input_boolean.auto_airco_bureau', 'input_boolean.auto_airco_slaapkamer']
        .filter(id => get(id) === 'on').length;
      document.getElementById('top-chips').innerHTML = `
        <span class="chip ${netW < 0 ? 'ok' : 'alert'}">⚡ ${Math.round(netW)} W</span>
        <span class="chip ok">🔋 ${soc}%</span>
        <span class="chip ${autoCnt > 0 ? 'ok' : ''}">🤖 ${autoCnt} / 3 auto</span>
      `;

      // Auto Airco master
      const masterOn = get('input_boolean.autoairco') === 'on';
      const masterBtn = document.getElementById('btn-autoairco');
      masterBtn.classList.toggle('on', masterOn);
      document.getElementById('autoairco-sub').textContent = masterOn
        ? `Actief · ${netW < 0 ? 'Overschot' : 'Netverbruik'} ${Math.abs(Math.round(netW))} W`
        : "Uitgeschakeld · airco's blijven manueel";
      document.getElementById('autoairco-badge').textContent = masterOn ? 'AAN' : 'UIT';

      // Kamers
      document.getElementById('airco-grid').innerHTML = ROOMS.map(r => {
        const cObj = map[r.climate];
        const st = cObj?.state || 'off';
        const curT = cObj?.attributes?.current_temperature ?? '—';
        const tgtT = parseFloat(cObj?.attributes?.temperature);
        const tgtStr = isNaN(tgtT) ? '—' : tgtT.toFixed(1);

        let autoHtml = '';
        if (r.auto) {
          const aOn = get(r.auto) === 'on';
          const minV = parseFloat(get(r.min)) || 0;
          const maxV = parseFloat(get(r.max)) || 0;
          autoHtml = `<div class="sub-row">
            <button class="sub-box ${aOn ? 'auto-on' : ''}" style="cursor:pointer;" onclick="callService('input_boolean','toggle',{entity_id:'${r.auto}'})">
              <span class="sub-lbl">🤖 AUTO</span>
              <span class="sub-val">${aOn ? 'Aan' : 'Uit'}</span>
            </button>
            <div class="sub-box min-box">
              <span class="sub-lbl">⬇ MIN</span>
              <div style="display:flex;align-items:center;gap:6px;">
                <button class="step-btn" style="width:26px;height:26px;font-size:0.9rem;" onclick="callService('input_number','decrement',{entity_id:'${r.min}'})">-</button>
                <span class="sub-val">${minV.toFixed(0)}°</span>
                <button class="step-btn" style="width:26px;height:26px;font-size:0.9rem;" onclick="callService('input_number','increment',{entity_id:'${r.min}'})">+</button>
              </div>
            </div>
            <div class="sub-box max-box">
              <span class="sub-lbl">⬆ MAX</span>
              <div style="display:flex;align-items:center;gap:6px;">
                <button class="step-btn" style="width:26px;height:26px;font-size:0.9rem;" onclick="callService('input_number','decrement',{entity_id:'${r.max}'})">-</button>
                <span class="sub-val">${maxV.toFixed(0)}°</span>
                <button class="step-btn" style="width:26px;height:26px;font-size:0.9rem;" onclick="callService('input_number','increment',{entity_id:'${r.max}'})">+</button>
              </div>
            </div>
          </div>`;
        }

        let fanHtml = '';
        if (r.fan) {
          const fOn = get(r.fan) === 'on';
          fanHtml = `<button class="fan-btn ${fOn ? 'on' : ''}" onclick="callService('light','toggle',{entity_id:'${r.fan}'})">
            <span>🌀 Ventilator</span><span>${fOn ? 'Draait' : 'Uit'}</span>
          </button>`;
        }

        const nextDown = isNaN(tgtT) ? 20 : tgtT - 0.5;
        const nextUp = isNaN(tgtT) ? 21 : tgtT + 0.5;

        return `<div class="card mode-${st}">
          <div class="card-head">
            <div><div class="room-name">${r.name}</div><div class="room-sub">${curT}°C · ${MODE_NL[st] || st}</div></div>
          </div>
          <div class="temp-ctrl">
            <span class="temp-target">${tgtStr}°C</span>
            <div class="step-btns">
              <button class="step-btn" onclick="callService('climate','set_temperature',{entity_id:'${r.climate}',temperature:${nextDown}})">−</button>
              <button class="step-btn" onclick="callService('climate','set_temperature',{entity_id:'${r.climate}',temperature:${nextUp}})">+</button>
            </div>
          </div>
          <div class="mode-row">
            <button class="mode-btn ${st === 'heat_cool' ? 'active' : ''}" onclick="callService('climate','set_hvac_mode',{entity_id:'${r.climate}',hvac_mode:'heat_cool'})">Auto</button>
            <button class="mode-btn ${st === 'cool' ? 'active' : ''}" onclick="callService('climate','set_hvac_mode',{entity_id:'${r.climate}',hvac_mode:'cool'})">Koelen</button>
            <button class="mode-btn ${st === 'heat' ? 'active' : ''}" onclick="callService('climate','set_hvac_mode',{entity_id:'${r.climate}',hvac_mode:'heat'})">Verwarmen</button>
            <button class="mode-btn ${st === 'off' ? 'active' : ''}" onclick="callService('climate','set_hvac_mode',{entity_id:'${r.climate}',hvac_mode:'off'})">Uit</button>
          </div>
          ${autoHtml}
          ${fanHtml}
        </div>`;
      }).join('');
    } catch (e) {
      pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
      document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
    }
  }
  refresh();
  setInterval(refresh, 3000);
