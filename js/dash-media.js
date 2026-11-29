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
      openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dashboards/dash-media.html.`);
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

  const expandedPlayers = new Set();
  function togglePlayerExpand(id) {
    if (expandedPlayers.has(id)) expandedPlayers.delete(id);
    else expandedPlayers.add(id);
    refresh();
  }

  function renderPlayer(map, id, label, allowPower = true) {
    const obj = map[id];
    const st = obj?.state || 'unavailable';
    const attrs = obj?.attributes || {};
    const active = !['off', 'unavailable', 'unknown', 'standby'].includes(st);
    const showCtrls = active || expandedPlayers.has(id);
    const title = attrs.media_title || attrs.app_name || '';
    const channel = attrs.media_channel || attrs.media_series_title || '';
    const source = attrs.source || '';
    const isPlaying = st === 'playing';
    const isPaused = st === 'paused';
    const isStopped = ['idle', 'off', 'standby'].includes(st);
    const stateCls = isPlaying ? 'is-playing' : (isPaused ? 'is-paused' : (isStopped ? 'is-stopped' : ''));
    const volPct = typeof attrs.volume_level === 'number' ? Math.round(attrs.volume_level * 100) : null;
    const isMuted = Boolean(attrs.is_volume_muted);
    const nowTxt = [source, channel, title].filter(Boolean).join(' • ') || (active ? 'Actief' : 'Uit / Stand-by');

    const ctrls = showCtrls ? `<div class="ctrl-row">
      <button class="m-btn" onclick="callService('media_player','media_previous_track',{entity_id:'${id}'})" title="Vorige">⏮</button>
      <button class="m-btn" onclick="callService('media_player','media_play_pause',{entity_id:'${id}'})" title="Afspelen/Pauze">▶</button>
      <button class="m-btn" onclick="callService('media_player','media_next_track',{entity_id:'${id}'})" title="Volgende">⏭</button>
      ${allowPower ? `<button class="m-btn" onclick="callService('media_player','toggle',{entity_id:'${id}'})" title="Aan/Uit">⏻</button>` : ''}
    </div>
    <div class="ctrl-row">
      <button class="m-btn" onclick="callService('media_player','volume_down',{entity_id:'${id}'})" title="Zachter">−</button>
      <button class="m-btn" onclick="callService('media_player','volume_mute',{entity_id:'${id}',is_volume_muted:${!isMuted}})" title="Dempen">${isMuted ? '🔇' : '🔊'}</button>
      <button class="m-btn" onclick="callService('media_player','volume_up',{entity_id:'${id}'})" title="Harder">+</button>
    </div>
    ${volPct !== null ? `<div class="vol-slider-row"><input class="vol-slider" type="range" min="0" max="100" value="${volPct}" onchange="callService('media_player','volume_set',{entity_id:'${id}',volume_level:this.value/100})"><span class="vol-pct">${volPct}%</span></div>` : ''}`
    : (allowPower ? `<div class="ctrl-row"><button class="m-btn" onclick="callService('media_player','toggle',{entity_id:'${id}'})">⏻ Aan / Uit</button></div>` : '');

    const stateBadge = !active
      ? `<span class="media-state" style="cursor:pointer" onclick="togglePlayerExpand('${id}')" title="Klik om bediening te tonen">${st}</span>`
      : `<span class="media-state" style="cursor:pointer" onclick="callService('media_player','turn_off',{entity_id:'${id}'})" title="Klik om casten te stoppen">${st}</span>`;

    const timerRow = id === 'media_player.hub_max' ? `<div class="ctrl-row">
      <button class="m-btn" onclick="callService('dash_cast','load_url',{entity_id:'media_player.hub_max',url:'${HA_URL}/local/dashboards/dash-cast-hub.html?token='+encodeURIComponent(getAuthToken()||''),force:true})">⚡ Cast Energie Panel</button>
      ${active ? `<button class="m-btn" style="border-color:rgba(239,68,68,0.45);color:var(--alert);" onclick="callService('media_player','turn_off',{entity_id:'media_player.hub_max'})">⏹ Stop Cast</button>` : ''}
    </div>` : '';

    return `<div class="media-box ${active ? 'active' : ''} ${stateCls}">
      <div class="media-head"><span class="media-name">${label}</span>${stateBadge}</div>
      <div class="media-now">${nowTxt}</div>
      ${ctrls}
      ${timerRow}
    </div>`;
  }

  const ROOMS = {
    tv_kijken: {
      title: '🍿 TV Kijken',
      devices: [
        { id: 'media_player.tv_woonkamer_philips', label: 'TV Woonkamer', type: 'tv', allowPower: true }
      ]
    },
    woonkamer: {
      title: '🛋️ Woonkamer',
      devices: [
        { id: 'media_player.telenettvbox', label: '📺 Telenet TV-box', type: 'tvbox', allowPower: true },
        { id: 'media_player.atv_woonkamer', label: 'Apple TV Woonkamer', type: 'appletv', remote: 'remote.atv_woonkamer', allowPower: false }
      ]
    },
    speelkamer: {
      title: '🎮 Speelkamer',
      devices: [
        { id: 'media_player.tv_gastenkamer', label: 'TV Speelkamer', type: 'tv', allowPower: true }
      ]
    },
    slaapkamer: {
      title: '🛏️ Slaapkamer',
      devices: [
        { id: 'media_player.tv_slaapkamer_2', label: 'TV Slaapkamer', type: 'tv', allowPower: true },
        { id: 'media_player.atv_slaapkamer', label: 'Apple TV Slaapkamer', type: 'appletv', remote: 'remote.atv_slaapkamer', allowPower: false }
      ]
    },
    bureau: {
      title: '💻 Bureau',
      devices: [
        { id: 'media_player.atv_bureau', label: 'Apple TV Bureau', type: 'appletv', remote: 'remote.atv_bureau', allowPower: false }
      ]
    },
    cast_woonkamer: {
      title: '🔊 Cast • Woonkamer',
      devices: [
        { id: 'media_player.living', label: 'Living Speaker', type: 'cast', allowPower: false },
        { id: 'media_player.hub_max', label: 'Nest Hub Max', type: 'cast', allowPower: false }
      ]
    },
    cast_slaapkamer: {
      title: '🔊 Cast • Slaapkamer',
      devices: [
        { id: 'media_player.slaapkamer', label: 'Slaapkamer Speaker', type: 'cast', allowPower: false },
        { id: 'media_player.wekker_linda', label: 'Wekker Linda', type: 'cast', allowPower: false }
      ]
    },
    cast_badkamer: {
      title: '🔊 Cast • Badkamer',
      devices: [
        { id: 'media_player.badkamer', label: 'Badkamer Speaker', type: 'cast', allowPower: false }
      ]
    },
    cast_bureau: {
      title: '🔊 Cast • Bureau',
      devices: [
        { id: 'media_player.bureau', label: 'Bureau Speaker', type: 'cast', allowPower: false }
      ]
    }
  };

  const CAST_ROOMS = [
    { key: 'cast_woonkamer', label: '🛋️ Woonkamer' },
    { key: 'cast_slaapkamer', label: '🛏️ Slaapkamer' },
    { key: 'cast_badkamer', label: '🚿 Badkamer' },
    { key: 'cast_bureau', label: '💻 Bureau' }
  ];
  const openCastRooms = new Set(['cast_woonkamer']);

  function toggleCastRoom(key) {
    if (openCastRooms.has(key)) openCastRooms.delete(key);
    else openCastRooms.add(key);
    const el = document.getElementById(`cast-grp-${key}`);
    if (el) el.classList.toggle('open', openCastRooms.has(key));
  }

  function renderCastSection(map) {
    return `<section class="card">
      <div class="card-title"><span>🔊 Google Cast Speakers</span></div>
      ${CAST_ROOMS.map(r => {
        const room = ROOMS[r.key];
        const isOpen = openCastRooms.has(r.key);
        const anyActive = room.devices.some(d => isEntityActive(map[d.id]));
        return `<div class="cast-group ${isOpen ? 'open' : ''}" id="cast-grp-${r.key}">
          <div class="cast-group-head" onclick="toggleCastRoom('${r.key}')">
            <div class="cast-group-left">
              <span class="cast-chevron">▶</span>
              <button class="cast-room-btn" onclick="event.stopPropagation(); openRoomOverlay('${r.key}')">${r.label}</button>
              ${anyActive ? '<span class="media-state" style="background:var(--info);color:#fff;">actief</span>' : ''}
            </div>
            <div class="cast-group-actions">
              <button class="cast-ctrl-btn" onclick="event.stopPropagation(); openRoomOverlay('${r.key}')">🎛️ Bedien</button>
            </div>
          </div>
          <div class="cast-group-body">
            ${room.devices.map(d => renderPlayer(map, d.id, d.label, false)).join('')}
          </div>
        </div>`;
      }).join('')}
    </section>`;
  }

  let latestMap = {};
  let activeOverlayRoom = null;
  let activeOverlayDeviceId = null;

  function isEntityActive(obj) {
    const st = obj?.state || 'unavailable';
    return !['off', 'unavailable', 'unknown', 'standby'].includes(st);
  }

  function openRoomOverlay(roomKey) {
    const room = ROOMS[roomKey];
    if (!room) return;
    activeOverlayRoom = roomKey;
    const playingDev = room.devices.find(d => (latestMap[d.id]?.state) === 'playing');
    const activeDev = playingDev || room.devices.find(d => isEntityActive(latestMap[d.id])) || room.devices[0];
    activeOverlayDeviceId = activeDev?.id || null;
    renderDeviceOverlay();
    document.getElementById('device-modal').classList.add('open');
  }

  function closeRoomOverlay() {
    activeOverlayRoom = null;
    activeOverlayDeviceId = null;
    document.getElementById('device-modal').classList.remove('open');
  }

  function selectOverlayDevice(id) {
    activeOverlayDeviceId = id;
    renderDeviceOverlay();
  }

  document.getElementById('device-modal').addEventListener('click', (e) => {
    if (e.target.id === 'device-modal') closeRoomOverlay();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeOverlayRoom) closeRoomOverlay();
  });

  function renderDeviceOverlay() {
    if (!activeOverlayRoom) return;
    const room = ROOMS[activeOverlayRoom];
    const dev = room.devices.find(d => d.id === activeOverlayDeviceId) || room.devices[0];
    const obj = latestMap[dev.id] || {};
    const st = obj.state || 'unavailable';
    const attrs = obj.attributes || {};
    const active = isEntityActive(obj);
    const title = attrs.media_title || attrs.app_name || '';
    const channel = attrs.media_channel || attrs.media_series_title || '';
    const nowTxt = [channel, title].filter(Boolean).join(' • ') || (active ? 'Actief' : 'Uit / Stand-by');
    const volPct = typeof attrs.volume_level === 'number' ? Math.round(attrs.volume_level * 100) : null;
    const isMuted = Boolean(attrs.is_volume_muted);
    const sources = Array.isArray(attrs.source_list) ? attrs.source_list : [];
    const remoteId = dev.remote && latestMap[dev.remote] ? dev.remote : null;
    const showDpad = Boolean(remoteId) || dev.type === 'appletv' || dev.type === 'tvbox';

    const tabsHtml = room.devices.length > 1 ? `<div class="device-tabs">
      ${room.devices.map(d => {
        const dActive = isEntityActive(latestMap[d.id]);
        return `<button class="device-tab ${d.id === dev.id ? 'active' : ''} ${dActive ? 'playing' : ''}" onclick="selectOverlayDevice('${d.id}')">
          <span class="tab-dot"></span>${d.label}
        </button>`;
      }).join('')}
    </div>` : '';

    const isPlaying = st === 'playing';
    const isPaused = st === 'paused';
    const rewindCmd = remoteId
      ? `callService('remote','send_command',{entity_id:'${remoteId}',command:'rewind'})`
      : `callService('media_player','media_previous_track',{entity_id:'${dev.id}'})`;
    const ffCmd = remoteId
      ? `callService('remote','send_command',{entity_id:'${remoteId}',command:'fast_forward'})`
      : `callService('media_player','media_next_track',{entity_id:'${dev.id}'})`;

    const powerHtml = `<div>
      <div class="ctrl-section-lbl">Voeding &amp; Afspelen</div>
      <div class="remote-row">
        <button class="remote-btn" onclick="callService('media_player','media_previous_track',{entity_id:'${dev.id}'})" title="Naar begin / Vorige">⏮</button>
        <button class="remote-btn" onclick="${rewindCmd}" title="Terugspoelen">⏪</button>
        <button class="remote-btn ${isPlaying ? 'is-playing' : ''}" onclick="callService('media_player','media_play',{entity_id:'${dev.id}'})" title="Afspelen">▶</button>
        <button class="remote-btn ${isPaused ? 'is-paused' : ''}" onclick="callService('media_player','media_pause',{entity_id:'${dev.id}'})" title="Pauze" aria-pressed="${isPaused}">⏸</button>
        <button class="remote-btn" onclick="callService('media_player','media_stop',{entity_id:'${dev.id}'})" title="Stop">⏹</button>
        <button class="remote-btn" onclick="${ffCmd}" title="Verder spoelen">⏩</button>
        <button class="remote-btn" onclick="callService('media_player','media_next_track',{entity_id:'${dev.id}'})" title="Naar einde / Volgende">⏭</button>
        ${dev.allowPower ? `<button class="remote-btn" onclick="callService('media_player','toggle',{entity_id:'${dev.id}'})" title="Aan/Uit">⏻</button>` : ''}
      </div>
    </div>`;

    const volHtml = `<div>
      <div class="ctrl-section-lbl">Volume</div>
      <div class="vol-row">
        <button class="remote-btn vol-btn" onclick="callService('media_player','volume_down',{entity_id:'${dev.id}'})" title="Zachter">−</button>
        <button class="remote-btn vol-btn" onclick="callService('media_player','volume_mute',{entity_id:'${dev.id}',is_volume_muted:${!isMuted}})" title="Dempen">${isMuted ? '🔇' : '🔊'}</button>
        <button class="remote-btn vol-btn" onclick="callService('media_player','volume_up',{entity_id:'${dev.id}'})" title="Harder">+</button>
      </div>
      ${volPct !== null ? `<div class="vol-slider-row"><input class="vol-slider" type="range" min="0" max="100" value="${volPct}" onchange="callService('media_player','volume_set',{entity_id:'${dev.id}',volume_level:this.value/100})"><span class="vol-pct">${volPct}%</span></div>` : ''}
    </div>`;

    const sendNav = (cmd) => remoteId
      ? `callService('remote','send_command',{entity_id:'${remoteId}',command:'${cmd}'})`
      : `callService('media_player','media_${cmd === 'select' ? 'play_pause' : cmd}',{entity_id:'${dev.id}'})`;

    const dpadHtml = showDpad ? `<div>
      <div class="ctrl-section-lbl">Navigatie ${remoteId ? '(Remote)' : ''}</div>
      <div class="dpad">
        <button class="m-btn" onclick="${sendNav('menu')}" title="Menu">↩ Menu</button>
        <button class="m-btn" onclick="${sendNav('up')}" title="Omhoog">▲</button>
        <button class="m-btn" onclick="${sendNav('home')}" title="Home">⌂ Home</button>
        <button class="m-btn" onclick="${sendNav('left')}" title="Links">◀</button>
        <button class="m-btn dpad-ok" onclick="${sendNav('select')}" title="Selecteer">OK</button>
        <button class="m-btn" onclick="${sendNav('right')}" title="Rechts">▶</button>
        <div></div>
        <button class="m-btn" onclick="${sendNav('down')}" title="Omlaag">▼</button>
        <div></div>
      </div>
    </div>` : '';

    const sourcesHtml = sources.length > 0 ? `<div>
      <div class="ctrl-section-lbl">Bronnen &amp; Kanalen</div>
      <select class="source-select" onchange="if(this.value) callService('media_player','select_source',{entity_id:'${dev.id}',source:this.value}); this.blur();">
        ${!attrs.source ? '<option value="">— Kies bron of kanaal —</option>' : ''}
        ${sources.map(src => {
          const safeAttr = src.replace(/"/g, '&quot;');
          return `<option value="${safeAttr}" ${attrs.source === src ? 'selected' : ''}>${src}</option>`;
        }).join('')}
      </select>
    </div>` : '';

    document.getElementById('device-box').innerHTML = `
      <div class="device-head">
        <h2>${room.title}</h2>
        <button class="device-close" onclick="closeRoomOverlay()" title="Sluiten">✕</button>
      </div>
      ${tabsHtml}
      <div class="device-status-card">
        <div class="device-status-top"><span>${dev.label}</span><span>${st}</span></div>
        <div class="device-now">${nowTxt}</div>
      </div>
      ${volHtml}
      ${powerHtml}
      ${dpadHtml}
      ${sourcesHtml}
    `;
  }

  async function refresh() {
    if (document.activeElement && document.activeElement.tagName === 'SELECT') return;
    const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
    try {
      const list = await fetchAllStates();
      const map = {};
      list.forEach(x => { if (x && x.entity_id) map[x.entity_id] = x; });
      latestMap = map;
      const get = id => map[id]?.state ?? null;

      pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
      document.getElementById('status-sub').textContent = 'Media & TV-boxen actief';

      const pauzeOn = get('input_boolean.tv_pauze') === 'on';

      document.getElementById('media-grid').innerHTML = `
        <section class="card">
          <div class="card-title clickable" onclick="openRoomOverlay('tv_kijken')"><span>🍿 TV Kijken</span><span class="title-hint">🎛️ Bedien</span></div>
          ${renderPlayer(map, 'media_player.tv_woonkamer_philips', 'TV Woonkamer', true)}
        </section>

        <section class="card card-tv-pauze">
          <div class="card-title"><span>⏸ TV Pauze</span></div>
          <button class="pauze-btn ${pauzeOn ? 'on' : ''}" style="margin-bottom:0;" onclick="if(confirm('${pauzeOn ? 'TV Pauze uitschakelen?' : 'TV Pauze inschakelen?'}')) callService('input_boolean','toggle',{entity_id:'input_boolean.tv_pauze'})">
            <span>⏸ TV Pauze</span><span>${pauzeOn ? 'AAN' : 'UIT'}</span>
          </button>
        </section>

        <section class="card">
          <div class="card-title clickable" onclick="openRoomOverlay('woonkamer')"><span>🛋️ Woonkamer</span><span class="title-hint">🎛️ Bedien</span></div>
          ${renderPlayer(map, 'media_player.telenettvbox', '📺 Telenet TV-box', true)}
          ${renderPlayer(map, 'media_player.atv_woonkamer', 'Apple TV Woonkamer', false)}
        </section>

        <section class="card">
          <div class="card-title clickable" onclick="openRoomOverlay('speelkamer')"><span>🎮 Speelkamer</span><span class="title-hint">🎛️ Bedien</span></div>
          ${renderPlayer(map, 'media_player.tv_gastenkamer', 'TV Speelkamer', true)}
        </section>

        <section class="card">
          <div class="card-title clickable" onclick="openRoomOverlay('slaapkamer')"><span>🛏️ Slaapkamer</span><span class="title-hint">🎛️ Bedien</span></div>
          ${renderPlayer(map, 'media_player.tv_slaapkamer_2', 'TV Slaapkamer', true)}
          ${renderPlayer(map, 'media_player.atv_slaapkamer', 'Apple TV Slaapkamer', false)}
        </section>

        <section class="card">
          <div class="card-title clickable" onclick="openRoomOverlay('bureau')"><span>💻 Bureau</span><span class="title-hint">🎛️ Bedien</span></div>
          ${renderPlayer(map, 'media_player.atv_bureau', 'Apple TV Bureau', false)}
        </section>

        ${renderCastSection(map)}
      `;
      if (activeOverlayRoom) renderDeviceOverlay();
    } catch (e) {
      pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
      document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
    }
  }
  refresh();
  setInterval(refresh, 3000);
