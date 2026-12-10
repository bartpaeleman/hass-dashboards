// ════════════════════════════════════════════════════════════════
  // CONFIGURATIE (geen tokens in dit bestand)
  // ════════════════════════════════════════════════════════════════
  const HA_URL = window.location.origin.startsWith('http') && window.location.hostname !== '' && window.location.hostname !== 'localhost'
    ? window.location.origin
    : 'http://192.168.0.220:8123';

  const REFRESH_MS = 3000;
  const MANUAL_TOKEN_KEY = 'hass_manual_token';
  const THEME_KEY = 'hass_dashboard_theme';

  // Thema-beheer (auto / dark / light)
  function applyTheme(mode) {
    const root = document.documentElement;
    const btn = document.getElementById('theme-toggle');
    if (mode === 'light') {
      root.setAttribute('data-theme', 'light');
      btn.textContent = '☀️ Licht';
    } else if (mode === 'dark') {
      root.setAttribute('data-theme', 'dark');
      btn.textContent = '🌙 Donker';
    } else {
      root.removeAttribute('data-theme');
      btn.textContent = '🌓 Auto';
    }
  }

  let currentTheme = localStorage.getItem(THEME_KEY) || 'auto';
  applyTheme(currentTheme);

  document.getElementById('theme-toggle').addEventListener('click', () => {
    const order = ['auto', 'light', 'dark'];
    currentTheme = order[(order.indexOf(currentTheme) + 1) % order.length];
    if (currentTheme === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, currentTheme);
    applyTheme(currentTheme);
  });

  function getAuthToken() {
    const manual = localStorage.getItem(MANUAL_TOKEN_KEY);
    if (manual) return manual;
    try {
      const raw = localStorage.getItem('hassTokens') || (window.parent && window.parent.localStorage && window.parent.localStorage.getItem('hassTokens'));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.access_token) return parsed.access_token;
      }
    } catch (e) {
      // Cross-origin of niet beschikbaar
    }
    return null;
  }

  function openTokenModal(errMsg = '') {
    const errEl = document.getElementById('token-error');
    if (errMsg) {
      errEl.textContent = errMsg;
      errEl.style.display = 'block';
    } else {
      errEl.style.display = 'none';
    }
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
      refreshDashboard();
    } catch (e) {
      openTokenModal(`Verbinding mislukt (${e.message}). Open dit dashboard bij voorkeur via ${HA_URL}/local/live-dashboard.html.`);
    }
  });

  function updateClock() {
    const now = new Date();
    document.getElementById('clock').textContent = now.toLocaleTimeString('nl-BE');
  }
  setInterval(updateClock, 1000);
  updateClock();

  let authPaused = false;
  async function fetchAllStates() {
    if (authPaused) throw new Error('Wachten op geldig token');
    const token = getAuthToken();
    if (!token) {
      authPaused = true;
      openTokenModal();
      throw new Error('Geen toegangstoken ingesteld');
    }
    const res = await fetch(`${HA_URL}/api/states`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });
    if (res.status === 401 || res.status === 403) {
      authPaused = true;
      localStorage.removeItem(MANUAL_TOKEN_KEY);
      openTokenModal();
      throw new Error('Ongeldig of verlopen token');
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    authPaused = false;
    return res.json();
  }

  function num(val, decimals = 0) {
    const n = parseFloat(val);
    return isNaN(n) ? null : n.toFixed(decimals);
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  async function refreshDashboard() {
    const pill = document.getElementById('conn-pill');
    const dot = document.getElementById('conn-dot');

    try {
      const results = await fetchAllStates();
      const map = {};
      results.forEach(item => {
        if (item && item.entity_id) map[item.entity_id] = item;
      });

      const get = id => (map[id] && map[id].state !== 'unavailable' && map[id].state !== 'unknown') ? map[id].state : null;

      // Status & Header
      const statusText = get('sensor.energie_status') || 'Live energie-monitoring actief';
      setText('energy-status-text', statusText);
      pill.textContent = 'LIVE';
      pill.classList.remove('error');
      dot.style.background = 'var(--battery)';

      // Zonnepanelen
      const solarW = parseFloat(get('sensor.zonneenergie_productie_nu')) || 0;
      setText('svg-solar-w', `${Math.round(solarW)} W`);
      setText('bot-solar-now', `${Math.round(solarW)} W`);
      setText('svg-solar-today', `Vandaag: ${num(get('sensor.energy_production_today'), 1) ?? '—'} kWh`);
      setText('val-solar-rem', `${num(get('sensor.energy_production_today_remaining'), 1) ?? '—'} kWh`);
      setText('val-solar-tom', `Morgen: ${num(get('sensor.energy_production_tomorrow'), 1) ?? '—'} kWh`);

      const peakTime = get('sensor.power_highest_peak_time_today');
      if (peakTime && peakTime.includes('T')) {
        const d = new Date(peakTime);
        setText('bot-peak-time', isNaN(d) ? peakTime : d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' }));
      } else {
        setText('bot-peak-time', peakTime ?? '—');
      }

      // Batterij
      const battSoc = parseFloat(get('sensor.batterij_soc'));
      const battW = parseFloat(get('sensor.batterij_vermogen')) || 0;
      const battStatus = get('sensor.batterij_status') || '—';
      setText('svg-batt-soc', isNaN(battSoc) ? '— %' : `${Math.round(battSoc)} %`);
      setText('val-batt-soc', isNaN(battSoc) ? '— %' : `${Math.round(battSoc)} %`);
      setText('svg-batt-w', `${Math.round(battW)} W`);
      setText('val-batt-w', `${Math.round(battW)} W`);
      setText('batt-status-badge', battStatus);
      if (!isNaN(battSoc)) {
        document.getElementById('batt-bar').style.width = `${Math.min(100, Math.max(0, battSoc))}%`;
      }

      // Stroomnet
      const gridNetW = parseFloat(get('sensor.p1_meter_power')) || 0;
      const gridInW = parseFloat(get('sensor.electriciteit_netverbruik_nu')) || 0;
      const gridOutW = parseFloat(get('sensor.electriciteit_injectie_nu')) || 0;
      const gridEl = document.getElementById('svg-grid-w');
      const boxGrid = document.getElementById('box-grid');

      if (gridOutW > 5 || gridNetW < 0) {
        setText('svg-grid-label', '⚡ INJECTIE');
        gridEl.textContent = `${Math.round(gridOutW > 5 ? gridOutW : Math.abs(gridNetW))} W`;
        gridEl.setAttribute('class', 'node-val c-grid-out');
        boxGrid.setAttribute('stroke', 'var(--grid-out)');
      } else if (Math.round(gridNetW) === 0) {
        setText('svg-grid-label', '⚡ IDLE');
        gridEl.textContent = '0 W';
        gridEl.setAttribute('class', 'node-val');
        boxGrid.setAttribute('stroke', 'var(--border)');
      } else {
        setText('svg-grid-label', '⚡ AFNAME');
        gridEl.textContent = `${Math.round(gridNetW)} W`;
        gridEl.setAttribute('class', 'node-val c-grid-in');
        boxGrid.setAttribute('stroke', 'var(--grid-in)');
      }

      setText('svg-grid-tariff', `Tarief: ${get('sensor.p1_meter_tariff') ?? '—'}`);
      setText('bot-grid-in', `${Math.round(gridInW)} W`);
      setText('bot-grid-out', `${Math.round(gridOutW)} W`);

      // Huis & Autonomie
      const homeW = parseFloat(get('sensor.huisverbruik_totaal')) || 0;
      setText('svg-home-w', `${Math.round(homeW)} W`);
      setText('svg-auto-idx', `Autonomie: ${num(get('sensor.energie_autonomie_index'), 0) ?? '—'}%`);
      setText('svg-peak-kw', `${num(get('sensor.p1_meter_peak_demand_current_month'), 2) ?? '—'} kW`);
      const brutoW = parseFloat(get('sensor.actueel_bruto_elektriciteitsverbruik'));
      setText('bot-bruto', isNaN(brutoW) ? '— W' : `${Math.round(brutoW)} W`);
      const netDepW = parseFloat(get('sensor.net_afhankelijkheid'));
      setText('bot-net-dep', isNaN(netDepW) ? '— W' : `${Math.round(netDepW)} W`);

      // Airco Solar Eligible
      const aircoBadge = document.getElementById('solar-eligible-badge');
      const aircoElig = get('sensor.airco_solar_eligible');
      aircoBadge.textContent = `Airco Solar: ${aircoElig ?? '—'}`;
      if (aircoElig && (aircoElig.toLowerCase() === 'on' || aircoElig.toLowerCase() === 'true' || aircoElig.toLowerCase() === 'ja')) {
        aircoBadge.classList.add('ok');
      } else {
        aircoBadge.classList.remove('ok');
      }

      // Dagtotalen & Kosten
      setText('val-elec-today', `${num(get('sensor.electriciteit_vandaag'), 2) ?? '—'} kWh`);
      setText('val-inj-today', `${num(get('sensor.injectie_vandaag'), 2) ?? '—'} kWh`);
      setText('val-gas-today', `${num(get('sensor.gasverbruik_vandaag'), 2) ?? '—'} m³`);
      setText('val-co2', `${num(get('sensor.electricity_maps_co2_intensiteit'), 0) ?? '—'}`);

      const calcTotalCost = (usageId, unitPriceId) => {
        const u = parseFloat(get(usageId));
        const p = parseFloat(get(unitPriceId));
        return (!isNaN(u) && !isNaN(p)) ? (u * p).toFixed(1) : '—';
      };
      setText('cost-elec', `€ ${calcTotalCost('sensor.electriciteit_vandaag', 'input_number.elektriciteit_kost_gemiddeld')}`);
      setText('cost-inj', `€ ${calcTotalCost('sensor.injectie_vandaag', 'input_number.elektriciteit_injectie_gemiddeld')}`);
      setText('cost-gas', `€ ${calcTotalCost('sensor.gasverbruik_vandaag', 'input_number.gas_kost_gemiddeld')}`);

      // SVG Animaties
      const lineSolar = document.getElementById('line-solar');
      lineSolar.classList.toggle('visible', solarW > 15);

      const lineGrid = document.getElementById('line-grid');
      if (gridOutW > 15) {
        lineGrid.setAttribute('stroke', 'var(--grid-out)');
        lineGrid.classList.add('visible', 'reverse');
      } else if (gridInW > 15 || gridNetW > 15) {
        lineGrid.setAttribute('stroke', 'var(--grid-in)');
        lineGrid.classList.add('visible');
        lineGrid.classList.remove('reverse');
      } else {
        lineGrid.classList.remove('visible');
      }

      const lineBatt = document.getElementById('line-batt');
      if (Math.abs(battW) > 15) {
        lineBatt.classList.add('visible');
        lineBatt.classList.toggle('reverse', battW < 0);
      } else {
        lineBatt.classList.remove('visible');
      }

    } catch (err) {
      pill.textContent = 'OFFLINE';
      pill.classList.add('error');
      dot.style.background = 'var(--grid-in)';
      setText('energy-status-text', `Verbindingsfout: ${err.message}`);
    }
  }

  refreshDashboard();
  setInterval(refreshDashboard, REFRESH_MS);

  // ════════════════════════════════════════════════════════════════
  // GRAFIEKEN (Home Assistant Energy Dashboard stijl)
  // ════════════════════════════════════════════════════════════════
  let hourlyChart = null, monthlyChart = null;

  async function refreshCharts() {
    if (authPaused) return;
    const token = getAuthToken();
    if (!token) return;

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const startISO = startOfDay.toISOString();

    try {
      const ents = 'sensor.electriciteit_vandaag,sensor.injectie_vandaag,sensor.energy_production_today,sensor.gasverbruik_vandaag,sensor.batterij_vermogen';
      const res = await fetch(`${HA_URL}/api/history/period/${startISO}?filter_entity_id=${ents}&minimal_response&no_attributes`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) return;
      const data = await res.json();

      const byId = {};
      data.forEach(arr => { if (arr && arr.length) byId[arr[0].entity_id] = arr; });

      // Helper: delta per uur uit cumulatieve dagteller
      const deltaPerHour = (arr) => {
        const maxH = Array(24).fill(null);
        (arr || []).forEach(p => {
          const d = new Date(p.last_changed);
          const h = d.getHours();
          const v = parseFloat(p.state);
          if (!isNaN(v) && (maxH[h] === null || v > maxH[h])) maxH[h] = v;
        });
        const out = Array(24).fill(0);
        let prev = null;
        for (let h = 0; h < 24; h++) {
          if (maxH[h] !== null) {
            if (prev === null) {
              out[h] = 0;
            } else {
              const diff = maxH[h] >= prev ? maxH[h] - prev : maxH[h];
              out[h] = Number(diff.toFixed(2));
            }
            prev = maxH[h];
          }
        }
        return out;
      };

      // Batterij laden/ontladen gemiddeld W -> kWh per uur
      const battPos = Array(24).fill(0), battNeg = Array(24).fill(0), battCnt = Array(24).fill(0);
      (byId['sensor.batterij_vermogen'] || []).forEach(p => {
        const d = new Date(p.last_changed);
        const v = parseFloat(p.state);
        if (!isNaN(v)) {
          const h = d.getHours();
          if (v > 0) battPos[h] += v; else battNeg[h] += v;
          battCnt[h]++;
        }
      });
      const battDischarge = battPos.map((s, i) => battCnt[i] ? Number((s / battCnt[i] / 1000).toFixed(2)) : 0);
      const battCharge = battNeg.map((s, i) => battCnt[i] ? Number((s / battCnt[i] / 1000).toFixed(2)) : 0);

      const hLabels = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
      const hGridIn = deltaPerHour(byId['sensor.electriciteit_vandaag']);
      const hGridOut = deltaPerHour(byId['sensor.injectie_vandaag']).map(v => -v);
      const hSolar = deltaPerHour(byId['sensor.energy_production_today']);
      const hGas = deltaPerHour(byId['sensor.gasverbruik_vandaag']);

      const sumArr = a => a.reduce((acc, v) => acc + Math.abs(v), 0).toFixed(2);
      setText('chart-elec-total', `${sumArr(hGridIn)} kWh`);
      setText('chart-gas-total', `${sumArr(hGas)} m³`);

      // 1. Elektriciteit (Gestapeld, positief & negatief)
      const ctxH = document.getElementById('chart-hourly').getContext('2d');
      if (hourlyChart) hourlyChart.destroy();
      hourlyChart = new Chart(ctxH, {
        type: 'bar',
        data: {
          labels: hLabels,
          datasets: [
            { label: 'Zonne-energie', data: hSolar, backgroundColor: '#f59e0b', borderRadius: 3 },
            { label: 'Batterij opladen', data: battDischarge, backgroundColor: '#10b981', borderRadius: 3 },
            { label: 'Netverbruik', data: hGridIn, backgroundColor: '#3b82f6', borderRadius: 3 },
            { label: 'Batterij ontladen', data: battCharge, backgroundColor: '#ec4899', borderRadius: 3 },
            { label: 'Net injectie', data: hGridOut, backgroundColor: '#8b5cf6', borderRadius: 3 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { labels: { color: '#94a3b8', boxWidth: 10, font: { size: 11 } } } },
          scales: {
            x: { stacked: true, ticks: { color: '#64748b', maxTicksLimit: 8 }, grid: { display: false } },
            y: { stacked: true, ticks: { color: '#64748b' }, grid: { color: 'rgba(148,163,184,0.1)' }, title: { display: true, text: 'kWh', color: '#64748b' } }
          }
        }
      });

      // 2. Gasverbruik (per uur vandaag)
      const ctxM = document.getElementById('chart-monthly').getContext('2d');
      if (monthlyChart) monthlyChart.destroy();
      monthlyChart = new Chart(ctxM, {
        type: 'bar',
        data: {
          labels: hLabels,
          datasets: [
            { label: 'Gasverbruik (m³)', data: hGas, backgroundColor: 'rgba(185, 28, 28, 0.8)', borderColor: '#ef4444', borderWidth: 1, borderRadius: 4 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: '#64748b', maxTicksLimit: 8 }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: '#64748b' }, grid: { color: 'rgba(148,163,184,0.1)' }, title: { display: true, text: 'm³', color: '#64748b' } }
          }
        }
      });
    } catch (e) {
      // Stil negeren als history niet beschikbaar is
    }
  }
  refreshCharts();
  setInterval(refreshCharts, 300000);
