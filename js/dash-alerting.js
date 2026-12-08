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
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dash-alerting.html.`);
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

  function toggleEntity(entityId) {
    callService('input_boolean', 'toggle', { entity_id: entityId });
  }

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
  const DAYS_NL = ['Zondag', 'Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag'];
  const MONTHS_NL = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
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
      el.textContent = `${DAYS_SHORT_NL[targetDate.getDay()]} ${targetDate.getDate()} ${MONTHS_SHORT_NL[targetDate.getMonth()]} ${hm}${suffix}`;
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
        const errTxt = await res.text().catch(() => '');
        const el = document.getElementById('wekker-next-info');
        if (el) el.textContent = `❌ Fout (${res.status}): ${errTxt || 'Opslaan mislukt'}`;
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
      const el = document.getElementById('wekker-next-info');
      if (el) el.textContent = `❌ Fout: ${e.message}`;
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
      document.getElementById('status-sub').textContent = 'Alerting & bediening actief';

      // Personen
      const updatePerson = (ent, imgId, stId, addrId, addrEnt) => {
        const isHome = get(ent) === 'home';
        document.getElementById(stId).textContent = isHome ? 'Thuis' : 'Weg';
        document.getElementById(addrId).textContent = get(addrEnt) || 'Adres onbekend';
        const pic = map[ent]?.attributes?.entity_picture;
        const imgEl = document.getElementById(imgId);
        if (pic) {
          imgEl.src = pic.startsWith('http') ? pic : `${HA_URL}${pic}`;
          imgEl.style.display = 'block';
          imgEl.className = `person-avatar ${isHome ? 'home' : 'away'}`;
        }
      };
      updatePerson('person.bartp', 'img-bart', 'st-bart', 'addr-bart', 'sensor.b63p15_geocoded_location');
      updatePerson('person.linda', 'img-linda', 'st-linda', 'addr-linda', 'sensor.iphone_linda_geocoded_location');

      const aanwezigCount = (get('input_boolean.bart_thuis') === 'on' ? 1 : 0)
        + (get('input_boolean.linda_thuis') === 'on' ? 1 : 0)
        + (get('input_boolean.gasten_thuis') === 'on' ? 1 : 0);
      document.getElementById('title-aanwezigheid').textContent = '🏠 Aanwezigheid';
      const aanwBadge = document.getElementById('aanwezigheid-badge');
      aanwBadge.textContent = `${aanwezigCount} aanwezig`;
      aanwBadge.className = `status-badge ${aanwezigCount > 0 ? 'ok' : ''}`;

      setBtn('btn-bart-thuis', get('input_boolean.bart_thuis'), 'on-ok', 'Aanwezig', 'Afwezig');
      setBtn('btn-linda-thuis', get('input_boolean.linda_thuis'), 'on-ok', 'Aanwezig', 'Afwezig');
      setBtn('btn-gasten-thuis', get('input_boolean.gasten_thuis'), 'on-ok', 'JA', 'NEE');
      setBtn('btn-notify-bart', get('input_boolean.notify_bart'), 'on-info');

      // Alarmen
      const alarmActief = get('input_boolean.alarm_actief') === 'on';
      const alarmBadge = document.getElementById('alarm-actief-badge');
      alarmBadge.textContent = alarmActief ? '🚨 ACTIEF' : '🛡️ OK';
      alarmBadge.className = `status-badge ${alarmActief ? 'alert' : 'ok'}`;
      const zone = get('input_text.actieve_zone');
      const zBtn = document.getElementById('btn-zone-reset');
      if (zone && zone !== 'Geen melding' && zone !== 'unknown') {
        zBtn.style.display = 'flex';
        zBtn.classList.add('on-alert');
        document.getElementById('txt-actieve-zone').textContent = zone;
      } else {
        zBtn.style.display = 'none';
      }
      setBtn('btn-alarm', get('input_boolean.alarm'), 'on-alert');
      setBtn('btn-fake', get('input_boolean.fakepresence'), 'on-info');
      setBtn('btn-bew-beneden', get('input_boolean.beweging_detectie_beneden'), 'on-alert');
      setBtn('btn-bew-boven', get('input_boolean.beweging_detectie_boven'), 'on-alert');
      setBtn('btn-bew-buiten', get('input_boolean.beweging_detectie_buiten'), 'on-alert');

      // Bewegingssensoren
      const MOTION_SENSORS = [
        { name: 'Voordeur',  motion: 'binary_sensor.voordeur_motion',      batt: 'sensor.voordeur_sensor_battery',      temp: 'sensor.voordeur_sensor_temperature',      lux: 'sensor.voordeur_sensor_illuminance' },
        { name: 'Inkomhal',  motion: 'binary_sensor.inkomhal_sensor_motion', batt: 'sensor.inkomhal_sensor_battery',      temp: 'sensor.inkomhal_sensor_temperature',      lux: 'sensor.inkomhal_sensor_illuminance' },
        { name: 'Eetkamer',  motion: 'binary_sensor.eetkamer_sensor_motion', batt: 'sensor.eetkamer_sensor_battery',      temp: 'sensor.eetkamer_sensor_temperature',      lux: 'sensor.eetkamer_sensor_illuminance' },
        { name: 'Trap',      motion: 'binary_sensor.trap_sensor_motion',     batt: 'sensor.trap_sensor_battery',          temp: 'sensor.trap_sensor_temperature',          lux: 'sensor.trap_sensor_illuminance' },
        { name: '1e Verd.',  motion: 'binary_sensor.1e_verdieping_sensor_motion', batt: 'sensor.1e_verdieping_sensor_battery', temp: 'sensor.1e_verdieping_sensor_temperature', lux: 'sensor.1e_verdieping_sensor_illuminance' },
        { name: '2de Verd.', motion: 'binary_sensor.2de_verdieping_sensor_motion', batt: 'sensor.2de_verdieping_sensor_battery', temp: 'sensor.2de_verdieping_sensor_temperature', lux: 'sensor.2de_verdieping_sensor_illuminance' },
        { name: 'Buiten',    motion: 'binary_sensor.achterdeur_motion',    batt: 'sensor.buitenlicht_sensor_battery',   temp: 'sensor.buitenlicht_sensor_temperature',   lux: 'sensor.buitenlicht_sensor_illuminance' }
      ];
      let anyMotion = false;
      const motionGrid = document.getElementById('motion-sensor-grid');
      if (motionGrid) {
        motionGrid.innerHTML = MOTION_SENSORS.map(s => {
          const isMotion = get(s.motion) === 'on';
          if (isMotion) anyMotion = true;
          const bRaw = get(s.batt);
          const bVal = bRaw !== null && !isNaN(parseInt(bRaw)) ? parseInt(bRaw) : null;
          const bColor = bVal === null ? 'var(--dim)' : bVal > 60 ? 'var(--ok)' : bVal > 25 ? 'var(--warn)' : 'var(--alert)';
          const tRaw = get(s.temp);
          const tVal = tRaw !== null && !isNaN(parseFloat(tRaw)) ? `${parseFloat(tRaw).toFixed(1)}°C` : '—';
          const lRaw = get(s.lux);
          const lVal = lRaw !== null && !isNaN(parseFloat(lRaw)) ? `${Math.round(parseFloat(lRaw))} lx` : '—';
          return `
            <div class="sensor-card ${isMotion ? 'alert' : 'ok'}">
              <div class="sensor-top">
                <div class="sensor-name"><span class="sensor-dot"></span>${s.name}</div>
                <span class="sensor-pill">${isMotion ? 'Beweging' : 'OK'}</span>
              </div>
              <div class="sensor-meta">
                <span style="color:${bColor}">🔋 ${bVal !== null ? bVal + '%' : '—'}</span>
                <span>🌡️ ${tVal}</span>
                <span>☀️ ${lVal}</span>
              </div>
            </div>`;
        }).join('');
        const sumBadge = document.getElementById('motion-summary-badge');
        if (sumBadge) {
          sumBadge.className = `status-badge ${anyMotion ? 'alert' : 'ok'}`;
          sumBadge.textContent = anyMotion ? '🚨 Beweging' : '🛡️ OK';
        }
      }

      // Bedtijd
      setBtn('btn-bedtijd', get('input_boolean.bedtijd'));
      setBtn('btn-tv-uit', get('input_boolean.tv_uitzetten'));
      setBtn('btn-tv-slaap', get('input_boolean.tv_slaapkamer_aan'));
      setBtn('btn-alle-licht', get('input_boolean.alle_lichten_aan_uit'));
      setBtn('btn-nachtlicht', get('input_boolean.nachtlampjes_aan'));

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
