(function () {
  const HA_URL = window.location.origin.startsWith('http') && window.location.hostname !== '' && window.location.hostname !== 'localhost'
    ? window.location.origin : 'http://192.168.0.220:8123';
  const MANUAL_TOKEN_KEY = 'hass_manual_token';
  const THEME_KEY = 'hass_dashboard_theme';

  let states = {};
  let ws = null;
  let msgId = 1;
  let authPaused = false;
  let alertDismissed = false;

  // Theme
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

  // Clock
  function updateDateTime() {
    const now = new Date();
    document.getElementById('clock').textContent = now.toLocaleTimeString('nl-BE');
    document.getElementById('date-line').textContent = now.toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  setInterval(updateDateTime, 1000);
  updateDateTime();

  // Auth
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
  document.getElementById('token-cancel-btn').addEventListener('click', () => document.getElementById('token-modal').classList.remove('open'));
  document.getElementById('token-save-btn').addEventListener('click', () => {
    const val = document.getElementById('token-input').value.trim();
    if (!val) return;
    localStorage.setItem(MANUAL_TOKEN_KEY, val);
    document.getElementById('token-modal').classList.remove('open');
    authPaused = false;
    connectWS();
  });

  const get = (id) => (states[id] && states[id].state !== 'unavailable' && states[id].state !== 'unknown') ? states[id].state : null;
  const getAttr = (id, attr) => (states[id] && states[id].attributes) ? states[id].attributes[attr] : null;

  function nlVac(val, isMop = false) {
    if (!val) return '—';
    const v = String(val).toLowerCase();
    const map = {
      docked: 'In dok', charging: 'Laden', cleaning: 'Schoonmaken', paused: 'Gepauzeerd',
      idle: 'Stand-by', returning: 'Terug naar dok', error: 'Fout',
      ok: 'OK', normal: 'OK', full: 'Vol', empty: 'Leeg', low: 'Laag',
      installed: 'Geplaatst', not_installed: 'Ontbreekt',
      charging_completed: 'Vol', not_charging: 'Niet laden'
    };
    if (isMop && v === 'installed') return 'OK';
    return map[v] || val;
  }

  async function callService(domain, service, data) {
    const token = getAuthToken();
    if (!token) { openTokenModal('Token vereist om acties uit te voeren.'); return; }
    try {
      await fetch(`${HA_URL}/api/services/${domain}/${service}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    } catch (e) { console.error('Service fout:', e); }
  }

  // Bind buttons
  document.querySelectorAll('.vac-btn[data-service]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [domain, service] = btn.dataset.service.split('.');
      callService(domain, service, { entity_id: btn.dataset.entity });
    });
  });

  // Bind selects
  document.querySelectorAll('select[data-entity]').forEach(sel => {
    sel.addEventListener('change', () => {
      callService('select', 'select_option', { entity_id: sel.dataset.entity, option: sel.value });
    });
  });

  let selectedRegions = new Set();

  function formatOptionLabel(val) {
    const v = String(val).toLowerCase();
    const map = {
      sweeping: 'Stofzuigen',
      mopping: 'Dweilen',
      sweeping_and_mopping: 'Stofzuigen & Dweilen',
      mopping_after_sweeping: 'Eerst Stofzuigen, Dan Dweilen',
      quiet: 'Stil',
      standard: 'Standaard',
      strong: 'Krachtig',
      turbo: 'Turbo',
      gentle: 'Zacht'
    };
    if (map[v]) return map[v];
    return String(val)
      .replace(/_/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }

  function syncSelect(id, entityId) {
    const sel = document.getElementById(id);
    if (!sel) return;
    const opts = getAttr(entityId, 'options') || [];
    const cur = get(entityId);
    if (opts.length && sel.dataset.opts !== JSON.stringify(opts)) {
      sel.dataset.opts = JSON.stringify(opts);
      sel.innerHTML = opts.map(o => `<option value="${o}">${formatOptionLabel(o)}</option>`).join('');
    }
    if (cur && sel.value !== cur) sel.value = cur;
    sel.disabled = !opts.length;
  }

  function renderRegions() {
    const listEl = document.getElementById('mobby-region-list');
    const goBtn = document.getElementById('mobby-clean-regions-btn');
    const rooms = getAttr('vacuum.mobby', 'rooms') || getAttr('camera.mobby_map', 'rooms');
    if (!rooms || typeof rooms !== 'object') return;

    const entries = Array.isArray(rooms)
      ? rooms.map(r => [r.id ?? r.segment_id, r.name ?? `Zone ${r.id}`])
      : Object.entries(rooms).map(([k, r]) => [Number(r.id ?? k), r.name ?? `Zone ${k}`]);

    if (!entries.length) {
      listEl.innerHTML = '<span class="maint-empty">Geen zones gevonden.</span>';
      return;
    }

    listEl.innerHTML = '';
    entries.forEach(([id, name]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `region-chip${selectedRegions.has(id) ? ' active' : ''}`;
      btn.textContent = name;
      btn.addEventListener('click', () => {
        if (selectedRegions.has(id)) selectedRegions.delete(id);
        else selectedRegions.add(id);
        btn.classList.toggle('active', selectedRegions.has(id));
        goBtn.disabled = selectedRegions.size === 0;
      });
      listEl.appendChild(btn);
    });
    goBtn.disabled = selectedRegions.size === 0;
  }

  document.getElementById('mobby-clean-regions-btn').addEventListener('click', () => {
    if (!selectedRegions.size) return;
    callService('dreame_vacuum', 'vacuum_clean_segment', {
      entity_id: 'vacuum.mobby',
      segments: Array.from(selectedRegions)
    });
  });

  function updateMap() {
    const pic = getAttr('camera.mobby_map', 'entity_picture');
    const img = document.getElementById('mobby-map-img');
    const modalImg = document.getElementById('mobby-map-modal-img');
    const ph = document.getElementById('mobby-map-placeholder');
    if (pic) {
      const url = `${HA_URL}${pic}&_t=${Math.floor(Date.now() / 15000)}`;
      img.onload = () => { img.classList.add('loaded'); ph.style.display = 'none'; };
      img.src = url;
      modalImg.src = url;
      document.getElementById('mobby-map-ts').textContent = new Date().toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
    }
  }

  document.getElementById('mobby-map-wrap').addEventListener('click', () => {
    document.getElementById('map-modal').classList.add('open');
  });
  document.getElementById('map-modal-close').addEventListener('click', () => {
    document.getElementById('map-modal').classList.remove('open');
  });
  document.getElementById('vac-alert-box').addEventListener('click', () => {
    alertDismissed = true;
    document.getElementById('vac-alert-box').classList.remove('show');
  });

  function render() {
    const alerts = [];

    // Mobby
    document.getElementById('mobby-status').textContent = nlVac(get('sensor.mobby_status') || get('vacuum.mobby'));
    const mBatt = parseFloat(get('sensor.mobby_battery_level'));
    document.getElementById('mobby-batt').textContent = isNaN(mBatt) ? '—%' : `${Math.round(mBatt)}%`;
    document.getElementById('mobby-batt-tile').className = `tile ${!isNaN(mBatt) && mBatt < 20 ? 'c-alert' : (!isNaN(mBatt) && mBatt < 40 ? 'c-warn' : 'c-ok')}`;

    const mCharge = get('sensor.mobby_charging_status') || (get('binary_sensor.mobby_charging_state') === 'on' ? 'charging' : 'not_charging');
    document.getElementById('mobby-charge').textContent = nlVac(mCharge);

    const area = get('sensor.mobby_cleaned_area');
    document.getElementById('mobby-area').textContent = area ? `${Math.round(parseFloat(area))} m²` : '—';
    const cTime = get('sensor.mobby_cleaning_time');
    document.getElementById('mobby-time').textContent = cTime ? `${Math.round(parseFloat(cTime))} min` : '—';

    document.getElementById('mobby-clean-w').textContent = nlVac(get('sensor.mobby_clean_water_tank_status'));
    document.getElementById('mobby-dirty-w').textContent = nlVac(get('sensor.mobby_dirty_water_tank_status'));
    document.getElementById('mobby-bag').textContent = nlVac(get('sensor.mobby_dust_bag_status'));
    document.getElementById('mobby-mop').textContent = nlVac(get('sensor.mobby_mop_pad'), true);

    syncSelect('sel-cleaning-mode', 'select.mobby_cleaning_mode');
    syncSelect('sel-suction-level', 'select.mobby_suction_level');
    renderRegions();

    if (get('binary_sensor.mobby_problem') === 'on') alerts.push('Mobby: Probleem gedetecteerd');
    const mErr = get('sensor.mobby_error');
    if (mErr && mErr !== 'no_error' && mErr !== 'none') alerts.push(`Mobby fout: ${mErr}`);
    const mLowW = get('sensor.mobby_low_water_warning');
    if (mLowW && mLowW !== 'no_warning' && mLowW !== 'none') alerts.push('Mobby: Schoonwatertank bijna leeg');

    // Onderhoud
    const maintSensors = [
      ['Hoofdborstel', 'sensor.mobby_main_brush_left'],
      ['Zijborstel', 'sensor.mobby_side_brush_left'],
      ['Filter', 'sensor.mobby_filter_left'],
      ['Dweilpad', 'sensor.mobby_mop_pad_left'],
      ['Sensor', 'sensor.mobby_sensor_dirty_left']
    ];
    const maintHtml = maintSensors
      .map(([lbl, id]) => {
        const val = parseFloat(get(id));
        if (isNaN(val)) return null;
        const pct = Math.max(0, Math.min(100, Math.round(val)));
        const cls = pct < 15 ? 'alert' : (pct < 35 ? 'warn' : '');
        return `<div class="maint-row">
          <div class="maint-head"><span>${lbl}</span><span>${pct}%</span></div>
          <div class="maint-bar"><div class="maint-fill ${cls}" style="width:${pct}%"></div></div>
        </div>`;
      })
      .filter(Boolean)
      .join('');
    if (maintHtml) document.getElementById('mobby-maint-list').innerHTML = maintHtml;

    // Dusty (Roomba)
    const rStatus = nlVac(get('sensor.roomba_status'));
    document.getElementById('roomba-status').textContent = rStatus;
    document.getElementById('roomba-st-short').textContent = rStatus;
    const accu = parseFloat(get('sensor.roomba_accu'));
    document.getElementById('roomba-accu').textContent = isNaN(accu) ? '—%' : `${Math.round(accu)}%`;
    document.getElementById('roomba-accu-tile').className = `tile ${!isNaN(accu) && accu < 20 ? 'c-alert' : (!isNaN(accu) && accu < 40 ? 'c-warn' : 'c-ok')}`;

    const binIn = get('binary_sensor.roomba_afvalbak_aanwezig') === 'on';
    document.getElementById('roomba-bin').textContent = binIn ? 'OK' : 'Mis';
    document.getElementById('roomba-bin-tile').className = `tile ${binIn ? 'c-ok' : 'c-alert'}`;
    if (!binIn && get('binary_sensor.roomba_afvalbak_aanwezig') !== null) alerts.push('Dusty: Afvalbak ontbreekt');

    const binFull = get('binary_sensor.roomba_afvalbak_vol') === 'on';
    document.getElementById('roomba-full').textContent = binFull ? 'Vol' : 'OK';
    document.getElementById('roomba-full-tile').className = `tile ${binFull ? 'c-alert' : 'c-ok'}`;
    if (binFull) alerts.push('Dusty: Afvalbak is vol');

    // Alerts
    const alertBox = document.getElementById('vac-alert-box');
    if (alerts.length && !alertDismissed) {
      alertBox.textContent = `⚠️ ${alerts.join(' • ')}`;
      alertBox.classList.add('show');
    } else if (!alerts.length) {
      alertDismissed = false;
      alertBox.classList.remove('show');
    }

    updateMap();
  }

  function setConn(ok, txt) {
    document.getElementById('conn-dot').className = `brand-dot ${ok ? 'ok' : 'err'}`;
    document.getElementById('status-sub').textContent = txt;
  }

  function connectWS() {
    if (authPaused) return;
    const token = getAuthToken();
    if (!token) { setConn(false, 'Geen toegangstoken'); openTokenModal(); return; }

    const wsUrl = HA_URL.replace(/^http/, 'ws') + '/api/websocket';
    ws = new WebSocket(wsUrl);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'auth_required') {
        ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      } else if (msg.type === 'auth_ok') {
        setConn(true, 'Verbonden met Home Assistant');
        ws.send(JSON.stringify({ id: msgId++, type: 'get_states' }));
        ws.send(JSON.stringify({ id: msgId++, type: 'subscribe_events', event_type: 'state_changed' }));
      } else if (msg.type === 'auth_invalid') {
        authPaused = true;
        setConn(false, 'Ongeldig token');
        openTokenModal('Toegangstoken is ongeldig.');
      } else if (msg.type === 'result' && Array.isArray(msg.result)) {
        msg.result.forEach(s => { states[s.entity_id] = s; });
        render();
      } else if (msg.type === 'event' && msg.event && msg.event.data && msg.event.data.new_state) {
        const ns = msg.event.data.new_state;
        states[ns.entity_id] = ns;
        render();
      }
    };
    ws.onclose = () => {
      setConn(false, 'Verbinding verbroken, opnieuw verbinden...');
      setTimeout(connectWS, 4000);
    };
  }

  connectWS();
  setInterval(updateMap, 15000);
})();
