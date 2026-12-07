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
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dash-verlichting.html.`);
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

  async function toggleLight(entityId) {
    const token = getAuthToken();
    if (!token) return;
    const domain = entityId.split('.')[0];
    await fetch(`${HA_URL}/api/services/${domain}/toggle`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity_id: entityId })
    });
    setTimeout(refresh, 300);
  }

  const SECTIONS = [
    {
      title: '🤖 Autolichten', isAuto: true, cols: 2,
      items: [
        { id: 'input_boolean.avondlichten', name: 'Avondlichten', full: true },
        { id: 'input_boolean.portaal_licht', name: 'Portaal' },
        { id: 'input_boolean.koepel_licht', name: 'Koepel' },
        { id: 'input_boolean.kerstkrans_switch', name: 'Kerstkrans' },
        { id: 'input_boolean.auto_licht_garage_kerst', name: 'Garage' },
        { id: 'input_boolean.plantentuin_licht', name: 'Plantentuin' },
        { id: 'input_boolean.achtertuin_licht', name: 'Tuinhuis' }
      ]
    },
    {
      title: '🛋️ Zones', cols: 2,
      items: [
        { id: 'light.zetels', name: 'Zetels' },
        { id: 'light.tv', name: 'TV' },
        { id: 'light.tv_woonkamer_ambilight', name: 'Ambilight', hideIfUnavail: true },
        { id: 'light.computer', name: 'Computer' }
      ]
    },
    {
      title: '🚪 Aankomst', group: 'light.aankomst', cols: 2,
      items: [
        { id: 'light.portaal', name: 'Portaal' },
        { id: 'light.inkomhal', name: 'Inkomhal' }
      ]
    },
    {
      title: '🪜 Trap', group: 'light.trap', cols: 2,
      items: [
        { id: 'light.1e_verdieping', name: '1e Verdieping' },
        { id: 'light.2de_verdieping', name: '2de Verdieping' }
      ]
    },
    {
      title: '📺 Ambilight', group: 'light.ambilight', cols: 3,
      items: [
        { id: 'light.living_voor_links', name: 'Voor Links' },
        { id: 'light.living_strip_voor', name: 'Strip Voor' },
        { id: 'light.living_voor_rechts', name: 'Voor Rechts' },
        { id: 'light.living_achter_links', name: 'Achter Links' },
        { id: 'light.living_achter_rechts', name: 'Achter Rechts' }
      ]
    },
    {
      title: '📺 TV', group: 'light.tv', cols: 3, showIfOn: 'light.tv',
      items: [
        { id: 'light.tv_living_links', name: 'TV Links' },
        { id: 'light.tv_living_midden', name: 'TV Midden' },
        { id: 'light.tv_living_rechts', name: 'TV Rechts' }
      ]
    },
    {
      title: '🍽️ Eetgedeelte', cols: 2,
      items: [
        { id: 'light.keuken_2', name: 'Keuken' },
        { id: 'light.eetkamer', name: 'Eetkamer' }
      ]
    },
    {
      title: '💻 Bureau Living', group: 'light.computer', cols: 2, showIfOn: 'light.computer',
      items: [
        { id: 'light.bureau_living_links', name: 'Bureau Links' },
        { id: 'light.bureau_living_rechts', name: 'Bureau Rechts' }
      ]
    },
    {
      title: '💺 Zetels', group: 'light.zetels', cols: 2,
      items: [
        { id: 'light.zetel_linda_links', name: 'Linda Links' },
        { id: 'light.zetel_linda_rechts', name: 'Linda Rechts' },
        { id: 'light.zetel_bart_links', name: 'Bart Links' },
        { id: 'light.zetel_bart_rechts', name: 'Bart Rechts' },
        { id: 'light.leeslamp', name: 'Leeslamp', full: true }
      ]
    },
    {
      title: '🎄 Kerstverlichting', group: 'light.kerstverlichting', cols: 3, showIfAvail: 'light.kerstboom',
      items: [
        { id: 'light.kerst_gang', name: 'Gang' },
        { id: 'light.kerstkrans', name: 'Krans' },
        { id: 'light.on_off_plug_1', name: 'Garage' },
        { id: 'light.kerstboom', name: 'Kerstboom' },
        { id: 'light.kerst_eetkamer', name: 'Eetkamer' },
        { id: 'light.kerst_keuken', name: 'Keuken' },
        { id: 'light.kerst_living', name: 'Living' },
        { id: 'light.kerst_vaas', name: 'Vaas' },
        { id: 'light.kerstman', name: 'Kerstman' }
      ]
    },
    {
      title: '🛏️ Slaapkamer', group: 'light.slaapkamer', cols: 2,
      items: [
        { id: 'light.nachtlampje_bart', name: 'Nachtlamp<br class="nl-break"> Bart' },
        { id: 'light.nachtlampje_linda', name: 'Nachtlamp<br class="nl-break"> Linda' }
      ]
    },
    {
      title: '🌳 Buiten', group: 'light.buiten', cols: 2,
      items: [
        { id: 'light.buiten', name: 'Buiten' },
        { id: 'light.plantentuin', name: 'Plantentuin' }
      ]
    },
    {
      title: '🏖️ Terras', group: 'light.buiten', cols: 3, showIfOn: 'light.buiten',
      items: [
        { id: 'light.buiten_1', name: 'Buiten 1' },
        { id: 'light.buiten_2', name: 'Buiten 2' },
        { id: 'light.ledstrip_buiten', name: 'Ledstrip' }
      ]
    },
    {
      title: '🌿 Plantentuin', group: 'light.plantentuin', cols: 4, showIfOn: 'light.plantentuin',
      items: [
        { id: 'light.tuin_spot_1', name: 'Spot 1' },
        { id: 'light.tuin_spot_2', name: 'Spot 2' },
        { id: 'light.tuin_spot_3', name: 'Spot 3' },
        { id: 'light.tuin_spot_4', name: 'Spot 4' }
      ]
    }
  ];

  let latestMap = {};
  let activeLightId = null;
  let holdTimer = null;
  let holdTriggered = false;

  function startHold(entityId) {
    holdTriggered = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holdTriggered = true;
      openLightModal(entityId);
    }, 450);
  }
  function cancelHold() { clearTimeout(holdTimer); }
  function handleLightClick(entityId) {
    if (holdTriggered) { holdTriggered = false; return; }
    toggleLight(entityId);
  }

  const collapsedSections = new Set();
  function toggleSection(title) {
    if (collapsedSections.has(title)) collapsedSections.delete(title);
    else collapsedSections.add(title);
    refresh();
  }

  async function toggleSectionLights(secIdx) {
    const sec = SECTIONS[secIdx];
    if (!sec) return;
    const token = getAuthToken();
    if (!token) return;
    const anyOn = sec.items.some(it => latestMap[it.id]?.state === 'on') || (sec.group && latestMap[sec.group]?.state === 'on');
    const svc = anyOn ? 'turn_off' : 'turn_on';
    const byDomain = {};
    sec.items.forEach(it => {
      const st = latestMap[it.id]?.state;
      if (it.hideIfUnavail && (!st || st === 'unavailable' || st === 'unknown')) return;
      const dom = it.id.split('.')[0];
      if (!byDomain[dom]) byDomain[dom] = [];
      byDomain[dom].push(it.id);
    });
    for (const [dom, ids] of Object.entries(byDomain)) {
      await fetch(`${HA_URL}/api/services/${dom}/${svc}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_id: ids })
      });
    }
    setTimeout(refresh, 350);
  }

  function startHoldSection(secIdx) {
    holdTriggered = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holdTriggered = true;
      const sec = SECTIONS[secIdx];
      if (!sec) return;
      const lightIds = sec.items.map(it => it.id).filter(id => id.startsWith('light.') && (!latestMap[id] || latestMap[id].state !== 'unavailable'));
      if (lightIds.length > 0) openLightModal(lightIds, sec.title);
    }, 450);
  }

  function handleSectionClick(secIdx) {
    if (holdTriggered) { holdTriggered = false; return; }
    toggleSectionLights(secIdx);
  }

  function openLightModal(entityIdOrList, customTitle) {
    const ids = Array.isArray(entityIdOrList) ? entityIdOrList.filter(id => id.startsWith('light.')) : [entityIdOrList].filter(id => id && id.startsWith('light.'));
    if (ids.length === 0) return;
    activeLightId = ids.length === 1 ? ids[0] : ids;
    const obj = latestMap[ids[0]] || {};
    const attrs = obj.attributes || {};
    document.getElementById('lm-title').textContent = customTitle ? `💡 ${customTitle}` : `💡 ${attrs.friendly_name || ids[0]}`;

    const modes = attrs.supported_color_modes || [];
    const hasBri = attrs.brightness !== undefined || modes.some(m => m !== 'onoff');
    const hasTemp = modes.includes('color_temp') || attrs.color_temp_kelvin !== undefined || attrs.color_temp !== undefined;
    const hasColor = modes.some(m => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(m));

    document.getElementById('lm-bri-row').style.display = hasBri ? 'flex' : 'none';
    document.getElementById('lm-temp-row').style.display = hasTemp ? 'flex' : 'none';
    document.getElementById('lm-color-row').style.display = hasColor ? 'flex' : 'none';

    const pct = attrs.brightness ? Math.round((attrs.brightness / 255) * 100) : 100;
    document.getElementById('lm-bri').value = pct;
    document.getElementById('lm-bri-val').textContent = `${pct}%`;

    if (hasTemp) {
      const minK = attrs.min_color_temp_kelvin || 2000;
      const maxK = attrs.max_color_temp_kelvin || 6500;
      const curK = attrs.color_temp_kelvin || (attrs.color_temp ? Math.round(1000000 / attrs.color_temp) : 3000);
      const tEl = document.getElementById('lm-temp');
      tEl.min = minK;
      tEl.max = maxK;
      tEl.value = Math.min(maxK, Math.max(minK, curK));
      document.getElementById('lm-temp-val').textContent = `${tEl.value} K`;
    }

    if (attrs.rgb_color && attrs.rgb_color.length === 3) {
      const hex = '#' + attrs.rgb_color.map(c => c.toString(16).padStart(2, '0')).join('');
      document.getElementById('lm-color').value = hex;
    }
    document.getElementById('light-modal').classList.add('open');
  }

  function closeLightModal() {
    document.getElementById('light-modal').classList.remove('open');
    activeLightId = null;
  }

  async function callLightService(service, data) {
    const token = getAuthToken();
    if (!token) return;
    await fetch(`${HA_URL}/api/services/light/${service}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    setTimeout(refresh, 300);
  }

  document.getElementById('lm-bri').addEventListener('input', (e) => {
    document.getElementById('lm-bri-val').textContent = `${e.target.value}%`;
  });
  document.getElementById('lm-bri').addEventListener('change', (e) => {
    if (activeLightId) callLightService('turn_on', { entity_id: activeLightId, brightness_pct: parseInt(e.target.value, 10) });
  });
  document.getElementById('lm-temp').addEventListener('input', (e) => {
    document.getElementById('lm-temp-val').textContent = `${e.target.value} K`;
  });
  document.getElementById('lm-temp').addEventListener('change', (e) => {
    if (activeLightId) callLightService('turn_on', { entity_id: activeLightId, color_temp_kelvin: parseInt(e.target.value, 10) });
  });
  function setLightTemp(kelvin) {
    const tEl = document.getElementById('lm-temp');
    const minK = parseInt(tEl.min, 10) || 2000;
    const maxK = parseInt(tEl.max, 10) || 6500;
    const val = Math.min(maxK, Math.max(minK, kelvin));
    tEl.value = val;
    document.getElementById('lm-temp-val').textContent = `${val} K`;
    if (activeLightId) callLightService('turn_on', { entity_id: activeLightId, color_temp_kelvin: val });
  }
  document.getElementById('lm-color').addEventListener('change', (e) => {
    if (!activeLightId) return;
    const h = e.target.value;
    const rgb = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    callLightService('turn_on', { entity_id: activeLightId, rgb_color: rgb });
  });
  document.getElementById('lm-toggle-btn').addEventListener('click', () => {
    if (activeLightId) toggleLight(activeLightId);
  });

  async function refresh() {
    const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
    try {
      const list = await fetchAllStates();
      const map = {};
      list.forEach(x => { if (x && x.entity_id) map[x.entity_id] = x; });
      latestMap = map;
      const get = id => map[id]?.state ?? null;

      pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
      document.getElementById('status-sub').textContent = 'Verlichting & zones actief';

      const html = SECTIONS.map((sec, secIdx) => {
        if (sec.showIfOn && get(sec.showIfOn) !== 'on') return '';
        if (sec.showIfAvail && (!get(sec.showIfAvail) || get(sec.showIfAvail) === 'unavailable')) return '';

        const grpState = sec.group ? get(sec.group) : null;
        const anyOn = sec.items.some(it => get(it.id) === 'on') || grpState === 'on';

        const gridCls = sec.cols === 4 ? 'btn-grid-4' : sec.cols === 3 ? 'btn-grid-3' : 'btn-grid';
        const btns = sec.items.map(it => {
          const st = get(it.id);
          if (it.hideIfUnavail && (!st || st === 'unavailable' || st === 'unknown')) return '';
          const isOn = st === 'on';
          const onCls = isOn ? (sec.isAuto ? 'on-ok' : 'on') : '';
          const fullCls = it.full ? 'l-btn-full' : '';
          const ico = sec.isAuto ? '🔘' : '💡';
          const holdAttr = it.id.startsWith('light.')
            ? `onpointerdown="startHold('${it.id}')" onpointerup="cancelHold()" onpointerleave="cancelHold()" oncontextmenu="event.preventDefault();openLightModal('${it.id}')" onclick="handleLightClick('${it.id}')"`
            : `onclick="toggleLight('${it.id}')"`;
          return `<button class="l-btn ${onCls} ${fullCls}" ${holdAttr}>
            <span>${ico} ${it.name}</span>
            <span class="l-state">${isOn ? 'AAN' : 'UIT'}</span>
          </button>`;
        }).join('');

        const secCls = sec.isAuto ? 'card-auto' : (sec.title.includes('Zones') ? 'card-zones' : (anyOn ? 'card-active-warn' : ''));
        const isCollapsed = collapsedSections.has(sec.title);
        const safeTitle = sec.title.replace(/'/g, "\\'");
        return `<section class="card ${secCls} ${isCollapsed ? 'collapsed' : ''}">
          <div class="card-title">
            <span class="sec-title-btn" onpointerdown="startHoldSection(${secIdx})" onpointerup="cancelHold()" onpointerleave="cancelHold()" oncontextmenu="event.preventDefault()" onclick="handleSectionClick(${secIdx})">${sec.title}</span>
            <span class="sec-chevron" onclick="toggleSection('${safeTitle}')">${isCollapsed ? '▸' : '▾'}</span>
          </div>
          <div class="${gridCls}">${btns}</div>
        </section>`;
      }).join('');

      document.getElementById('lights-grid').innerHTML = html;
    } catch (e) {
      pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
      document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
    }
  }
  refresh();
  setInterval(refresh, 3000);
