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
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dashmonitoring.html.`);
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

  async function runSpeedtest() {
    const token = getAuthToken();
    const btn = document.getElementById('btn-speedtest');
    if (!token || !btn) return;
    btn.textContent = '⏳ Bezig...';
    btn.disabled = true;
    try {
      await fetch(`${HA_URL}/api/services/homeassistant/update_entity`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_id: 'sensor.iperf3_speedtest' })
      });
    } catch (e) {}
    setTimeout(() => {
      btn.textContent = '▶ Manuele Speedtest';
      btn.style.borderColor = '';
      btn.disabled = false;
      refresh();
      refreshNetChart();
    }, 5000);
  }

  async function runPing() {
    const token = getAuthToken();
    const btn = document.getElementById('btn-ping');
    if (!token || !btn) return;
    btn.textContent = '⏳ Ping...';
    btn.disabled = true;
    try {
      await fetch(`${HA_URL}/api/services/homeassistant/update_entity`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_id: 'sensor.internet_ping_raw' })
      });
    } catch (e) {}
    setTimeout(() => {
      btn.textContent = '📡 Manuele Ping';
      btn.disabled = false;
      refresh();
      refreshNetChart();
    }, 2500);
  }

  async function refresh() {
    const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
    try {
      const list = await fetchAllStates();
      const map = {};
      list.forEach(x => { if (x && x.entity_id) map[x.entity_id] = x; });
      const get = id => map[id]?.state ?? null;

      pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
      document.getElementById('status-sub').textContent = 'Systeem- & batterijmonitoring actief';

      // Systeem
      const cpu = parseFloat(get('sensor.system_monitor_processor_use'));
      const ram = parseFloat(get('sensor.system_monitor_geheugengebruik'));
      document.getElementById('sys-cpu').textContent = isNaN(cpu) ? '—%' : `${cpu.toFixed(0)}%`;
      document.getElementById('sys-ram').textContent = isNaN(ram) ? '—%' : `${ram.toFixed(0)}%`;

      // Netwerk
      const inet = get('binary_sensor.internet_verbinding') === 'on';
      const inetEl = document.getElementById('inet-stat');
      inetEl.textContent = inet ? 'Online' : 'Offline';
      inetEl.className = inet ? 'ok' : 'alert';
      const iperf = map['sensor.iperf3_speedtest'];
      const downVal = iperf?.attributes?.download_mbps ?? get('sensor.iperf3_download');
      const upVal = iperf?.attributes?.upload_mbps ?? get('sensor.iperf3_upload');
      const pingVal = get('sensor.internet_ping_raw') ?? iperf?.attributes?.ping_ms ?? get('sensor.iperf3_ping');
      const down = downVal !== null && downVal !== undefined && !isNaN(parseFloat(downVal)) ? parseFloat(downVal).toFixed(1) : '—';
      const up = upVal !== null && upVal !== undefined && !isNaN(parseFloat(upVal)) ? parseFloat(upVal).toFixed(1) : '—';
      const ping = pingVal !== null && pingVal !== undefined && !isNaN(parseFloat(pingVal)) ? parseFloat(pingVal).toFixed(1) : '—';
      document.getElementById('net-spd').textContent = `${down} / ${up} Mbps`;
      document.getElementById('net-ping').textContent = `${ping} ms`;

      const routerOn = get('binary_sensor.router_verbinding') === 'on';
      const rEl = document.getElementById('net-router');
      rEl.textContent = routerOn ? 'Online' : 'Offline';
      rEl.className = `kpi-val ${routerOn ? 'ok' : 'alert'}`;
      document.getElementById('net-ip').textContent = get('sensor.myip') ?? '—';

      // Versies, Back-up & Plex
      const vLoc = get('sensor.versie_lokaal');
      const vDoc = get('sensor.laatste_versie_docker');
      const hassEl = document.getElementById('ver-hass');
      if (vLoc && vDoc && vLoc === vDoc) {
        hassEl.textContent = 'Up-to-date';
        hassEl.className = 'kpi-val ok';
      } else {
        hassEl.textContent = `${vLoc ?? '—'} / ${vDoc ?? '—'}`;
        hassEl.className = 'kpi-val warn';
      }
      const nasUp = get('update.homenas_update') === 'on';
      const nasEl = document.getElementById('ver-nas');
      nasEl.textContent = nasUp ? 'Update!' : 'Up-to-date';
      nasEl.className = `kpi-val ${nasUp ? 'warn' : 'ok'}`;

      const bakState = get('sensor.backup_backup_manager_state');
      const bakEl = document.getElementById('bak-state');
      bakEl.textContent = bakState === 'idle' ? 'OK' : (bakState || '—');
      bakEl.className = `kpi-val ${bakState === 'idle' ? 'ok' : ''}`;

      const bakLast = get('sensor.backup_last_successful_automatic_backup');
      if (bakLast && bakLast !== 'unknown' && bakLast !== 'unavailable') {
        const d = new Date(bakLast);
        document.getElementById('bak-last').textContent = isNaN(d) ? bakLast : d.toLocaleDateString('nl-BE', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
      } else {
        document.getElementById('bak-last').textContent = '—';
      }

      const plexRaw = get('sensor.homenas');
      const plexCount = parseInt(plexRaw, 10);
      const streamsTxt = !isNaN(plexCount)
        ? (plexCount === 1 ? '1 stream' : (plexCount > 1 ? `${plexCount} streams` : ''))
        : (plexRaw && plexRaw !== 'unavailable' && plexRaw !== 'unknown' ? plexRaw : '');
      const plexUpd = get('update.plex_media_server_update') ?? get('update.plex_update') ?? get('binary_sensor.plex_update');
      const plexUpdTxt = plexUpd === 'on' ? 'Update!' : (plexUpd === 'off' ? 'Up-to-date' : '');
      document.getElementById('plex-streams').textContent = [streamsTxt, plexUpdTxt].filter(Boolean).join(' • ') || '—';

      const vWeb = get('sensor.laatste_versie_website');
      const verWebEl = document.getElementById('ver-web');
      const verWebBox = document.getElementById('ver-web-box');
      if (vLoc && vWeb && vLoc === vWeb) {
        verWebEl.textContent = `✔ ${vWeb}`;
        verWebEl.className = 'kpi-val ok';
        if (verWebBox) { verWebBox.style.background = 'rgba(16, 185, 129, 0.14)'; verWebBox.style.borderColor = 'rgba(16, 185, 129, 0.45)'; }
      } else if (vWeb) {
        verWebEl.textContent = `✖ ${vWeb}`;
        verWebEl.className = 'kpi-val alert';
        if (verWebBox) { verWebBox.style.background = 'rgba(239, 68, 68, 0.14)'; verWebBox.style.borderColor = 'rgba(239, 68, 68, 0.45)'; }
      } else {
        verWebEl.textContent = '—';
        verWebEl.className = 'kpi-val';
        if (verWebBox) { verWebBox.style.background = ''; verWebBox.style.borderColor = ''; }
      }

      // NAS 1 & NAS 2 (QNAP)
      const fmtNum = (val, unit = '', warnAt = 80, alertAt = 92) => {
        const n = parseFloat(val);
        if (isNaN(n)) return { txt: '—', cls: 'kpi-val' };
        const cls = n >= alertAt ? 'kpi-val alert' : (n >= warnAt ? 'kpi-val warn' : 'kpi-val ok');
        return { txt: `${Math.round(n)}${unit}`, cls };
      };
      const setKpi = (id, obj) => {
        const el = document.getElementById(id);
        if (el) { el.textContent = obj.txt; el.className = obj.cls; }
      };
      const n1Temp = fmtNum(get('sensor.bureau_nas1_systeemtemperatuur'), '°C', 50, 65);
      const n1Cpu = fmtNum(get('sensor.bureau_nas1_cpu_gebruik'), '%', 80, 95);
      const n1Ram = fmtNum(get('sensor.bureau_nas1_geheugengebruik'), '%', 85, 95);
      const n1Vol1 = fmtNum(get('sensor.bureau_nas1_volume_used_datavol1'), '%', 80, 90);
      const n1Vol2 = fmtNum(get('sensor.bureau_nas1_volume_used_ssdvol1'), '%', 80, 90);
      setKpi('nas1-temp', n1Temp); setKpi('nas1-cpu', n1Cpu); setKpi('nas1-ram', n1Ram);
      setKpi('nas1-vol1', n1Vol1); setKpi('nas1-vol2', n1Vol2);
      const n1Nic0 = get('sensor.bureau_nas1_eth0_link') ?? '—';
      const n1Nic1 = get('sensor.bureau_nas1_eth1_link') ?? '—';
      const n1NicEl = document.getElementById('nas1-nic');
      if (n1NicEl) n1NicEl.textContent = `0:${n1Nic0} • 1:${n1Nic1}`;

      const n2St = get('sensor.bureau_nas2_status') ?? '—';
      const n2StEl = document.getElementById('nas2-status');
      if (n2StEl) {
        n2StEl.textContent = n2St;
        n2StEl.className = ['ok', 'good', 'online'].includes(n2St.toLowerCase()) ? 'ok' : 'warn';
      }
      const n2Temp = fmtNum(get('sensor.bureau_nas2_systeemtemperatuur'), '°C', 50, 65);
      const n2Cpu = fmtNum(get('sensor.bureau_nas2_cpu_gebruik'), '%', 80, 95);
      const n2Ram = fmtNum(get('sensor.bureau_nas2_geheugengebruik'), '%', 85, 95);
      const n2Vol1 = fmtNum(get('sensor.bureau_nas2_volume_used_volume_1'), '%', 80, 90);
      setKpi('nas2-temp', n2Temp); setKpi('nas2-cpu', n2Cpu); setKpi('nas2-ram', n2Ram); setKpi('nas2-vol1', n2Vol1);
      const n2Nic0 = get('sensor.bureau_nas2_eth0_link') ?? '—';
      const n2Nic1 = get('sensor.bureau_nas2_eth1_link') ?? '—';
      const n2NicEl = document.getElementById('nas2-nic');
      if (n2NicEl) n2NicEl.textContent = `0:${n2Nic0} • 1:${n2Nic1}`;

      const setSectionBadge = (id, level) => {
        const el = document.getElementById(id);
        if (!el) return;
        const bg = level === 'alert' ? '#ef4444' : (level === 'warn' ? '#f59e0b' : '#10b981');
        const txt = level === 'ok' ? 'ALLES OK' : 'ALARM';
        el.innerHTML = `<span style="background:${bg};color:#fff;padding:2px 8px;border-radius:999px;font-weight:700;font-size:0.72rem;">${txt}</span>`;
      };

      const sysClasses = ['ver-hass', 'ver-nas', 'bak-state', 'ver-web'].map(id => document.getElementById(id)?.className || '');
      const sysLevel = sysClasses.some(c => c.includes('alert')) ? 'alert' : (sysClasses.some(c => c.includes('warn')) ? 'warn' : 'ok');
      setSectionBadge('sys-status-badge', sysLevel);

      const nasClasses = [n1Temp.cls, n1Cpu.cls, n1Ram.cls, n1Vol1.cls, n1Vol2.cls, n2Temp.cls, n2Cpu.cls, n2Ram.cls, n2Vol1.cls];
      const nasLevel = nasClasses.some(c => c.includes('alert')) ? 'alert' : (nasClasses.some(c => c.includes('warn')) ? 'warn' : 'ok');
      setSectionBadge('nas-status-badge', nasLevel);

      setSectionBadge('net-status-badge', (!inet || !routerOn) ? 'alert' : 'ok');

      const nasSumEl = document.getElementById('nas-summary');
      if (nasSumEl) nasSumEl.textContent = `NAS1: ${n1Temp.txt} (${n1Cpu.txt} CPU) • NAS2: ${n2St} (${n2Temp.txt}) ▾`;

      // Alle apparaat-batterijen verzamelen (exclusief thuisbatterij/housekeeper/solar/ipad)
      const excludeWords = ['adj0b1302u', 'ha_housekeeper', 'housekeeper', 'solar', 'ipad', 'iphone', '63p15', 'thuisbatterij', 'batterij_vermogen', 'batterij_stroom', 'batterij_spanning', 'batterij_soc', 'mobby'];
      const batts = [];
      list.forEach(s => {
        const eid = s.entity_id.toLowerCase();
        if (eid === 'binary_sensor.front_door_batterij') return;
        const dc = s.attributes?.device_class;
        const unit = s.attributes?.unit_of_measurement;
        const isBatt = dc === 'battery' || ((eid.startsWith('sensor.') || eid.startsWith('binary_sensor.')) && (eid.includes('battery') || eid.includes('batterij')));
        if (!isBatt) return;
        if (s.state === 'unavailable' || s.state === 'unknown') return;
        if (excludeWords.some(w => eid.includes(w))) return;

        const name = (s.attributes?.friendly_name || s.entity_id).replace(/ batterij| battery/gi, '');
        if (excludeWords.some(w => name.toLowerCase().includes(w))) return;

        if (eid.startsWith('binary_sensor.')) {
          const needsReplace = s.state === 'on';
          batts.push({
            name,
            sortVal: needsReplace ? -1 : 101,
            display: needsReplace ? 'Vervangen!' : 'OK',
            urgent: needsReplace,
            low: needsReplace
          });
        } else {
          if (unit && unit !== '%') return;
          const pct = parseFloat(s.state);
          if (isNaN(pct) || pct < 0 || pct > 100) return;
          batts.push({
            name,
            sortVal: pct,
            display: `${Math.round(pct)}%`,
            urgent: pct <= 10,
            low: pct <= 25
          });
        }
      });

      // Sorteren op beschikbare capaciteit (laagste / urgent bovenaan)
      batts.sort((a, b) => a.sortVal - b.sortVal);
      const redCount = batts.filter(b => b.urgent).length;
      const orangeCount = batts.filter(b => !b.urgent && b.low).length;
      const greenCount = batts.filter(b => !b.urgent && !b.low).length;
      document.getElementById('batt-count').innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">` +
        `<span style="background:#ef4444;color:#fff;padding:2px 8px;border-radius:999px;font-weight:700;font-size:0.78rem;" title="Dringend (rood)">${redCount}</span>` +
        `<span style="background:#f59e0b;color:#fff;padding:2px 8px;border-radius:999px;font-weight:700;font-size:0.78rem;" title="Laag (oranje)">${orangeCount}</span>` +
        `<span style="background:#10b981;color:#fff;padding:2px 8px;border-radius:999px;font-weight:700;font-size:0.78rem;" title="OK (groen)">${greenCount}</span>` +
        `</span>`;

      // Dringende melding bovenaan (<= 10% of binary_sensor 'on')
      const urgentList = batts.filter(b => b.urgent);
      const banner = document.getElementById('urgent-banner');
      if (urgentList.length > 0) {
        banner.style.display = 'block';
        banner.innerHTML = `<strong>⚠️ Dringend batterij vervangen (≤ 10% of waarschuwing):</strong> ` +
          urgentList.map(b => `${b.name} (${b.display})`).join(' &bull; ');
      } else {
        banner.style.display = 'none';
      }

      const getBattIcon = (name) => {
        const n = name.toLowerCase();
        if (n.includes('front door') || n.includes('voordeur') && n.includes('slot') || n.includes('nuki') || n.includes('lock')) return '🔒';
        if (n.includes('dimmer') || n.includes('switch') || n.includes('knop') || n.includes('tap')) return '🎛️';
        if (n.includes('sensor') || n.includes('motion') || n.includes('beweging') || n.includes('deur')) return '📡';
        return '🔋';
      };

      document.getElementById('batt-grid').innerHTML = batts.map(b => {
        const cls = b.urgent ? 'crit' : b.low ? 'low' : '';
        const valCls = b.urgent ? 'alert' : b.low ? 'warn' : 'ok';
        return `<div class="batt-chip ${cls}"><span class="batt-name" title="${b.name}">${getBattIcon(b.name)} ${b.name}</span><span class="batt-val ${valCls}">${b.display}</span></div>`;
      }).join('');
    } catch (e) {
      pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
      document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
    }
  }
  refresh();
  setInterval(refresh, 3000);

  let netChart = null;
  async function refreshNetChart() {
    if (authPaused) return;
    const token = getAuthToken();
    if (!token) return;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 1, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const since = startOfToday.toISOString();
    try {
      const ents = 'sensor.iperf3_download,sensor.iperf3_upload,sensor.internet_ping_raw,sensor.iperf3_ping';
      const res = await fetch(`${HA_URL}/api/history/period/${since}?end_time=${encodeURIComponent(endOfToday.toISOString())}&filter_entity_id=${ents}&minimal_response&no_attributes`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) return;
      const data = await res.json();
      const byId = {};
      data.forEach(arr => { if (arr && arr.length) byId[arr[0].entity_id] = arr; });

      const dlArr = byId['sensor.iperf3_download'] || [];
      const upArr = byId['sensor.iperf3_upload'] || [];
      const pingArr = (byId['sensor.internet_ping_raw'] && byId['sensor.internet_ping_raw'].length)
        ? byId['sensor.internet_ping_raw']
        : (byId['sensor.iperf3_ping'] || []);

      const toHourPt = p => {
        const d = new Date(p.last_changed);
        return {
          d,
          x: d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600,
          y: parseFloat(p.state)
        };
      };

      const dlPts = dlArr
        .map(toHourPt)
        .filter(p => p.d > startOfToday && p.d <= endOfToday && !isNaN(p.y) && p.y >= 0 && p.y < 10000)
        .sort((a, b) => a.x - b.x);
      const upPts = upArr
        .map(toHourPt)
        .filter(p => p.d > startOfToday && p.d <= endOfToday && !isNaN(p.y) && p.y >= 0 && p.y < 10000)
        .sort((a, b) => a.x - b.x);
      const pingPts = pingArr
        .map(toHourPt)
        .filter(p => p.d > startOfToday && p.d <= endOfToday && !isNaN(p.y) && p.y >= 0 && p.y < 5000)
        .sort((a, b) => a.x - b.x);

      const fmtHour = v => {
        const h = Math.floor(v);
        const m = Math.round((v - h) * 60);
        return `${String(h).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`;
      };

      const ctx = document.getElementById('net-chart').getContext('2d');
      if (netChart) netChart.destroy();
      netChart = new Chart(ctx, {
        type: 'line',
        data: {
          datasets: [
            { label: 'Download (Mbps)', data: dlPts.map(p => ({ x: p.x, y: p.y })), borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.15)', fill: true, tension: 0.35, pointStyle: 'rect', pointRadius: 5, pointHoverRadius: 7, yAxisID: 'y' },
            { label: 'Upload (Mbps)', data: upPts.map(p => ({ x: p.x, y: p.y })), borderColor: '#f59e0b', backgroundColor: '#f59e0b', fill: false, tension: 0.35, pointStyle: 'rect', pointRadius: 6, pointHoverRadius: 8, yAxisID: 'yUpload' },
            { label: 'Ping (ms)', data: pingPts.map(p => ({ x: p.x, y: p.y })), borderColor: '#06b6d4', backgroundColor: 'rgba(6,182,212,0.1)', fill: false, tension: 0.35, pointRadius: 2, yAxisID: 'yPing' }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { labels: { color: '#94a3b8', boxWidth: 10, font: { size: 11 } } },
            tooltip: { callbacks: { title: items => items.length ? fmtHour(items[0].parsed.x) : '' } }
          },
          scales: {
            x: {
              type: 'linear', min: 0, max: 24,
              ticks: { color: '#64748b', stepSize: 4, font: { size: 10 }, callback: v => `${String(v).padStart(2, '0')}:00` },
              grid: { display: false }
            },
            y: { position: 'left', beginAtZero: true, ticks: { color: '#10b981', maxTicksLimit: 5, font: { size: 10 }, padding: 2 }, grid: { color: 'rgba(148,163,184,0.1)' } },
            yUpload: { position: 'right', min: 0, max: 50, ticks: { color: '#f59e0b', maxTicksLimit: 5, font: { size: 10 }, padding: 2 }, grid: { drawOnChartArea: false } },
            yPing: { position: 'right', beginAtZero: true, ticks: { color: '#06b6d4', maxTicksLimit: 5, font: { size: 10 }, padding: 2 }, grid: { drawOnChartArea: false } }
          }
        }
      });
    } catch (e) {}
  }
  refreshNetChart();
  setInterval(refreshNetChart, 300000);
