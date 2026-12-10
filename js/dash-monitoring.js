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

  async function runNetworkTest({ btnId, entityId, loadingLabel, defaultLabel, delayMs }) {
    const token = getAuthToken();
    const btn = document.getElementById(btnId);
    if (!token || !btn) return;
    btn.textContent = loadingLabel;
    btn.disabled = true;
    btn.style.opacity = '0.7';
    try {
      const res = await fetch(`${HA_URL}/api/services/homeassistant/update_entity`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_id: entityId })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      console.error(`Network test failed for ${btnId}:`, e);
    }
    setTimeout(() => {
      btn.textContent = defaultLabel;
      btn.style.borderColor = '';
      btn.style.opacity = '';
      btn.disabled = false;
      refresh();
      refreshNetChart();
    }, delayMs);
  }

  function runSpeedtest() {
    return runNetworkTest({
      btnId: 'btn-speedtest',
      entityId: 'sensor.iperf3_speedtest',
      loadingLabel: '⏳ Bezig...',
      defaultLabel: '▶ Manuele Speedtest',
      delayMs: 8000
    });
  }

  function runPing() {
    return runNetworkTest({
      btnId: 'btn-ping',
      entityId: ['sensor.internet_ping_raw', 'sensor.iperf3_ping'],
      loadingLabel: '⏳ Ping...',
      defaultLabel: '📡 Manuele Ping',
      delayMs: 2500
    });
  }

  async function refreshQnapUpdates() {
    const btn = document.getElementById('btn-qnap-refresh');
    if (btn) { btn.textContent = '⏳ Herladen...'; btn.disabled = true; }
    try {
      await refresh();
    } finally {
      const b = document.getElementById('btn-qnap-refresh');
      if (b) { b.textContent = '🔄 Status herladen'; b.disabled = false; }
    }
  }

  function setText(id, txt) {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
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
      setText('sys-cpu', isNaN(cpu) ? '—%' : `${cpu.toFixed(0)}%`);
      setText('sys-ram', isNaN(ram) ? '—%' : `${ram.toFixed(0)}%`);

      // Netwerk
      const inet = get('binary_sensor.internet_verbinding') === 'on';
      const inetEl = document.getElementById('inet-stat');
      if (inetEl) { inetEl.textContent = inet ? 'Online' : 'Offline'; inetEl.className = inet ? 'ok' : 'alert'; }
      const iperf = map['sensor.iperf3_speedtest'];
      const downVal = iperf?.attributes?.download_mbps ?? get('sensor.iperf3_download');
      const upVal = iperf?.attributes?.upload_mbps ?? get('sensor.iperf3_upload');
      const pingVal = get('sensor.internet_ping_raw') ?? iperf?.attributes?.ping_ms ?? get('sensor.iperf3_ping');
      const down = downVal !== null && downVal !== undefined && !isNaN(parseFloat(downVal)) ? parseFloat(downVal).toFixed(1) : '—';
      const up = upVal !== null && upVal !== undefined && !isNaN(parseFloat(upVal)) ? parseFloat(upVal).toFixed(1) : '—';
      const ping = pingVal !== null && pingVal !== undefined && !isNaN(parseFloat(pingVal)) ? parseFloat(pingVal).toFixed(1) : '—';
      setText('net-spd', `${down} / ${up} Mbps`);
      setText('net-ping', `${ping} ms`);

      const routerOn = get('binary_sensor.router_verbinding') === 'on';
      const rEl = document.getElementById('net-router');
      if (rEl) {
        rEl.textContent = routerOn ? 'Online' : 'Offline';
        rEl.className = `kpi-val ${routerOn ? 'ok' : 'alert'}`;
      }
      setText('net-ip', get('sensor.myip') ?? '—');

      // Versies, Back-up & Plex
      const vLoc = get('sensor.versie_lokaal');
      const vDoc = get('sensor.laatste_versie_docker');
      const hassEl = document.getElementById('ver-hass');
      if (hassEl) {
        if (vLoc && vDoc && vLoc === vDoc) {
          hassEl.textContent = 'Up-to-date';
          hassEl.className = 'kpi-val ok';
        } else {
          hassEl.textContent = `${vLoc ?? '—'} / ${vDoc ?? '—'}`;
          hassEl.className = 'kpi-val warn';
        }
      }
      const activeUpdates = Object.values(map).filter(ent =>
        ent &&
        ent.entity_id.startsWith('update.') &&
        !ent.entity_id.startsWith('update.home_assistant_') &&
        ent.state === 'on'
      );
      const nasEl = document.getElementById('ver-nas');
      if (nasEl) {
        if (activeUpdates.length > 0) {
          nasEl.innerHTML = activeUpdates.map(u => {
            const name = u.attributes?.friendly_name || u.entity_id.replace('update.', '');
            const ver = u.attributes?.latest_version || '';
            return `<div style="font-size:0.75rem;line-height:1.35;"><strong>${name}</strong>: UPDATE: ${ver}</div>`;
          }).join('');
          nasEl.className = 'kpi-val warn';
        } else {
          nasEl.textContent = 'Up-to-date';
          nasEl.className = 'kpi-val ok';
        }
      }

      const bakState = get('sensor.backup_backup_manager_state');
      const bakEl = document.getElementById('bak-state');
      if (bakEl) {
        bakEl.textContent = bakState === 'idle' ? 'OK' : (bakState || '—');
        bakEl.className = `kpi-val ${bakState === 'idle' ? 'ok' : ''}`;
      }

      const bakLast = get('sensor.backup_last_successful_automatic_backup');
      if (bakLast && bakLast !== 'unknown' && bakLast !== 'unavailable') {
        const d = new Date(bakLast);
        setText('bak-last', isNaN(d) ? bakLast : d.toLocaleDateString('nl-BE', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' }));
      } else {
        setText('bak-last', '—');
      }

      const plexRaw = get('sensor.homenas');
      const plexCount = parseInt(plexRaw, 10);
      const streamsTxt = !isNaN(plexCount)
        ? (plexCount === 1 ? '1 stream' : `${plexCount} streams`)
        : (plexRaw && plexRaw !== 'unavailable' && plexRaw !== 'unknown' ? plexRaw : '');
      const plexUpd = get('update.homenas_update') ?? get('update.plex_media_server_update') ?? get('update.plex_update') ?? get('binary_sensor.plex_update');
      const plexUpdTxt = plexUpd === 'on' ? 'Update!' : (plexUpd === 'off' ? 'Up-to-date' : '');
      setText('plex-streams', [streamsTxt, plexUpdTxt].filter(Boolean).join(' • ') || '—');

      const vWeb = get('sensor.laatste_versie_website');
      const verWebEl = document.getElementById('ver-web');
      const verWebBox = document.getElementById('ver-web-box');
      if (verWebEl) {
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
      const fmtNasNic = (id, nic0, nic1, ip) => {
        const el = document.getElementById(id);
        if (!el) return;
        const states = [nic0, nic1].map(v => String(v ?? '').toLowerCase());
        const upCount = states.filter(v => v === 'up').length;
        const ipValid = ip && ip !== 'onbekend' && ip !== 'unknown' && ip !== 'unavailable';
        const ipLines = ipValid ? String(ip).split(/\s*(?:,|\/|;)\s*/).filter(Boolean).join('<br>') : '';
        const ipHtml = ipLines
          ? `<br><span style="font-size:0.75rem;color:var(--muted);font-weight:500;">${ipLines}</span>`
          : '';
        if (upCount > 0) {
          el.innerHTML = `Verbonden (${upCount} ${upCount === 1 ? 'poort' : 'poorten'})${ipHtml}`;
          el.className = 'kpi-val ok';
        } else if (states.some(v => v === 'down')) {
          el.innerHTML = `Niet verbonden${ipHtml}`;
          el.className = 'kpi-val alert';
        } else {
          el.innerHTML = ipLines || '—';
          el.className = 'kpi-val';
        }
      };

      const n1Info = map['sensor.qnap1_info'];
      const n1Nic0 = get('sensor.bureau_nas1_eth0_link');
      const n1Nic1 = get('sensor.bureau_nas1_eth1_link');
      fmtNasNic('nas1-nic', n1Nic0, n1Nic1, n1Info?.attributes?.ip ?? n1Info?.state);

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
      const n2Info = map['sensor.qnap2_info'];
      const n2Nic0 = get('sensor.bureau_nas2_eth0_link');
      const n2Nic1 = get('sensor.bureau_nas2_eth1_link');
      fmtNasNic('nas2-nic', n2Nic0, n2Nic1, n2Info?.attributes?.ip ?? n2Info?.state);

      const setSectionBadge = (id, level, okText = 'ALLES OK') => {
        const el = document.getElementById(id);
        if (!el) return;
        const bg = level === 'alert' ? '#ef4444' : (level === 'warn' ? '#f59e0b' : '#10b981');
        const txt = level === 'ok' ? okText : 'ALARM';
        el.innerHTML = `<span style="background:${bg};color:#fff;padding:2px 8px;border-radius:999px;font-weight:700;font-size:0.72rem;">${txt}</span>`;
      };

      const sysClasses = ['ver-hass', 'ver-nas', 'bak-state', 'ver-web'].map(id => document.getElementById(id)?.className || '');
      const sysLevel = sysClasses.some(c => c.includes('alert')) ? 'alert' : (sysClasses.some(c => c.includes('warn')) ? 'warn' : 'ok');
      setSectionBadge('sys-status-badge', sysLevel);

      const renderNasUpdates = (elId, { hasData, fwUpdate, appCount, appList, installedBuild, availableBuild, dockerStopped, backupStatus, raid }) => {
        const el = document.getElementById(elId);
        if (!el) return;
        if (!hasData) {
          el.style.display = 'none';
          el.innerHTML = '';
          return;
        }
        const hasRaidErr = raid && raid !== 'OK';
        const hasBackupErr = backupStatus && backupStatus !== 'OK';
        const hasDockerErr = dockerStopped && dockerStopped !== 'Geen';
        if (fwUpdate || appCount > 0 || hasRaidErr || hasBackupErr || hasDockerErr) {
          const isCrit = fwUpdate || hasRaidErr || hasBackupErr;
          const border = isCrit ? 'rgba(239,68,68,0.6)' : 'rgba(245,158,11,0.55)';
          const bg = isCrit ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)';
          const titleColor = isCrit ? 'var(--alert)' : 'var(--warn)';
          const parts = [];
          if (fwUpdate) {
            const buildInfo = (installedBuild && availableBuild && installedBuild !== availableBuild) ? ` (build ${installedBuild} → ${availableBuild})` : '';
            parts.push(`<div style="font-weight:700;color:${titleColor};">⚠️ QNAP Firmware update beschikbaar${buildInfo}</div>`);
          }
          if (appCount > 0) {
            const itemsHtml = appList.length
              ? `<ul style="margin:4px 0 0 18px;padding:0;line-height:1.45;">${appList.map(a => `<li>${a}</li>`).join('')}</ul>`
              : '';
            parts.push(`<div style="font-weight:700;color:${fwUpdate ? 'var(--text)' : titleColor};margin-top:${fwUpdate ? '6px' : '0'};">📦 ${appCount} QNAP app-update${appCount === 1 ? '' : 's'} beschikbaar:</div>${itemsHtml}`);
          }
          if (hasRaidErr) parts.push(`<div style="font-weight:700;color:var(--alert);margin-top:4px;">💾 RAID: ${raid}</div>`);
          if (hasBackupErr) parts.push(`<div style="font-weight:700;color:var(--alert);margin-top:4px;">☁️ Backup: ${backupStatus} <span style="font-weight:400;font-size:0.72rem;opacity:0.8;">(klik om te wissen)</span></div>`);
          if (hasDockerErr) parts.push(`<div style="font-weight:700;color:var(--warn);margin-top:4px;">🐳 Gestopte Docker: ${dockerStopped}</div>`);
          if (elId === 'nas1-updates-alert' && (fwUpdate || appCount > 0)) {
            parts.push(`<div style="margin-top:8px;"><button type="button" class="theme-btn" id="btn-qnap-refresh" onclick="refreshQnapUpdates()">🔄 Status herladen</button></div>`);
          }
          el.style.cssText = `display:block;margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid ${border};background:${bg};font-size:0.8rem;${hasBackupErr && elId === 'nas1-updates-alert' ? 'cursor:pointer;' : ''}`;
          el.innerHTML = parts.join('');
          if (elId === 'nas1-updates-alert' && hasBackupErr) {
            el.onclick = (e) => {
              if (e.target && e.target.closest('button')) return;
              localStorage.setItem('nas1_dismissed_backup_err', String(backupStatus));
              refresh();
            };
          } else {
            el.onclick = null;
          }
        } else {
          el.onclick = null;
          el.style.cssText = 'display:block;margin-top:10px;padding:8px 12px;border-radius:10px;border:1px solid rgba(16,185,129,0.45);background:rgba(16,185,129,0.12);font-size:0.8rem;font-weight:600;color:var(--ok);';
          el.innerHTML = '✅ Firmware en apps up-to-date';
        }
      };

      const qnapAppsEnt = map['sensor.qnap_app_updates'];
      const qnapAppCount = parseInt(qnapAppsEnt?.state, 10) || 0;
      const qnapAppsRaw = qnapAppsEnt?.attributes?.apps;
      const qnapAppList = (qnapAppsRaw && qnapAppsRaw !== 'Geen')
        ? String(qnapAppsRaw).split(',').map(s => s.trim()).filter(Boolean)
        : [];
      const qnapFwUpdate = get('binary_sensor.qnap_firmware_update') === 'on';
      const rawBackupStatus = n1Info?.attributes?.backup_status;
      const dismissedBackup = localStorage.getItem('nas1_dismissed_backup_err');
      const effectiveBackupStatus = (rawBackupStatus && String(rawBackupStatus) === dismissedBackup) ? null : rawBackupStatus;
      renderNasUpdates('nas1-updates-alert', {
        hasData: Boolean(qnapAppsEnt || map['binary_sensor.qnap_firmware_update']),
        fwUpdate: qnapFwUpdate,
        appCount: qnapAppCount,
        appList: qnapAppList,
        installedBuild: qnapAppsEnt?.attributes?.installed_build,
        availableBuild: qnapAppsEnt?.attributes?.available_build,
        dockerStopped: n1Info?.attributes?.docker_stopped,
        backupStatus: effectiveBackupStatus,
        raid: n1Info?.attributes?.raid
      });

      const n2FwRaw = String(n2Info?.attributes?.fw_update ?? '').toUpperCase();
      const n2AppCount = parseInt(n2Info?.attributes?.app_count, 10);
      const n2AppsRaw = n2Info?.attributes?.apps;
      const n2AppList = (n2AppsRaw && n2AppsRaw !== 'Geen')
        ? String(n2AppsRaw).split(',').map(s => s.trim()).filter(Boolean)
        : [];
      const n2HasUpdateData = Boolean(n2Info && (n2FwRaw === 'ON' || n2FwRaw === 'OFF' || !isNaN(n2AppCount)));
      renderNasUpdates('nas2-updates-alert', {
        hasData: n2HasUpdateData,
        fwUpdate: n2FwRaw === 'ON',
        appCount: isNaN(n2AppCount) ? 0 : n2AppCount,
        appList: n2AppList,
        raid: n2Info?.attributes?.raid
      });

      const nasClasses = [n1Temp.cls, n1Cpu.cls, n1Ram.cls, n1Vol1.cls, n1Vol2.cls, n2Temp.cls, n2Cpu.cls, n2Ram.cls, n2Vol1.cls];
      if (qnapFwUpdate) nasClasses.push('alert');
      else if (qnapAppCount > 0) nasClasses.push('warn');
      const nasLevel = nasClasses.some(c => c.includes('alert')) ? 'alert' : (nasClasses.some(c => c.includes('warn')) ? 'warn' : 'ok');
      setSectionBadge('nas-status-badge', nasLevel);

      setSectionBadge('net-status-badge', (!inet || !routerOn) ? 'alert' : 'ok', 'ONLINE');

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

      const banner = document.getElementById('urgent-banner');
      if (banner) banner.style.display = 'none';

      const getBattIcon = (name) => {
        const n = name.toLowerCase();
        if (n.includes('front door') || n.includes('voordeur') && n.includes('slot') || n.includes('nuki') || n.includes('lock')) return '🔒';
        if (n.includes('dimmer') || n.includes('switch') || n.includes('knop') || n.includes('tap')) return '🎛️';
        if (n.includes('sensor') || n.includes('motion') || n.includes('beweging') || n.includes('deur')) return '📡';
        return '🔋';
      };

      const groups = [
        { key: 'red', label: '🔴 Dringend (≤ 10% / waarschuwing)', items: batts.filter(b => b.urgent), defaultOpen: true },
        { key: 'orange', label: '🟠 Laag (11% – 25%)', items: batts.filter(b => !b.urgent && b.low), defaultOpen: true },
        { key: 'green', label: '🟢 OK (> 25%)', items: batts.filter(b => !b.urgent && !b.low), defaultOpen: false }
      ];

      const battGridEl = document.getElementById('batt-grid');
      if (battGridEl) {
        battGridEl.innerHTML = groups.filter(g => g.items.length > 0).map(g => {
          const saved = localStorage.getItem(`hass_batt_group:${g.key}`);
          const isOpen = saved !== null ? saved === '1' : g.defaultOpen;
          const chips = g.items.map(b => {
            const cls = b.urgent ? 'crit' : b.low ? 'low' : '';
            const valCls = b.urgent ? 'alert' : b.low ? 'warn' : 'ok';
            return `<div class="batt-chip ${cls}"><span class="batt-name" title="${b.name}">${getBattIcon(b.name)} ${b.name}</span><span class="batt-val ${valCls}">${b.display}</span></div>`;
          }).join('');
          return `<details class="batt-group" data-batt-group="${g.key}"${isOpen ? ' open' : ''}>` +
            `<summary class="batt-group-title"><span>${g.label} (${g.items.length})</span><span>▾</span></summary>` +
            `<div class="batt-grid">${chips}</div></details>`;
        }).join('');

        battGridEl.querySelectorAll('details[data-batt-group]').forEach(det => {
          det.addEventListener('toggle', () => {
            localStorage.setItem(`hass_batt_group:${det.dataset.battGroup}`, det.open ? '1' : '0');
          });
        });
      }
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
        .filter(p => p.d > startOfToday && p.d <= endOfToday && p.x >= 6 && p.x <= 23 && !isNaN(p.y) && p.y >= 0 && p.y < 10000)
        .sort((a, b) => a.x - b.x);
      const upPts = upArr
        .map(toHourPt)
        .filter(p => p.d > startOfToday && p.d <= endOfToday && p.x >= 6 && p.x <= 23 && !isNaN(p.y) && p.y >= 0 && p.y < 10000)
        .sort((a, b) => a.x - b.x);
      const pingPts = pingArr
        .map(toHourPt)
        .filter(p => p.d > startOfToday && p.d <= endOfToday && p.x >= 6 && p.x <= 23 && !isNaN(p.y) && p.y >= 0 && p.y < 5000)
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
              type: 'linear', min: 6, max: 23,
              ticks: { color: '#64748b', stepSize: 2, font: { size: 10 }, callback: v => `${String(v).padStart(2, '0')}:00` },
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
