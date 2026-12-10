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
    openTokenModal(`Verbinding mislukt (${e.message}). Open via ${HA_URL}/local/dashboards/dash-weather.html.`);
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

const WEATHER_ICONS = {
  0: { text: 'Onbewolkt', icon: 'clear-day' },
  1: { text: 'Licht bewolkt', icon: 'partly-cloudy-day' },
  2: { text: 'Half bewolkt', icon: 'partly-cloudy-day' },
  3: { text: 'Bewolkt', icon: 'overcast' },
  45: { text: 'Mist', icon: 'fog' },
  48: { text: 'Rijmende mist', icon: 'fog' },
  51: { text: 'Lichte motregen', icon: 'drizzle' },
  53: { text: 'Matige motregen', icon: 'drizzle' },
  55: { text: 'Dichte motregen', icon: 'drizzle' },
  61: { text: 'Lichte regen', icon: 'rain' },
  63: { text: 'Matige regen', icon: 'rain' },
  65: { text: 'Zware regen', icon: 'extreme-rain' },
  71: { text: 'Lichte sneeuw', icon: 'snow' },
  73: { text: 'Matige sneeuw', icon: 'snow' },
  75: { text: 'Zware sneeuw', icon: 'extreme-snow' },
  80: { text: 'Lichte buien', icon: 'rain' },
  81: { text: 'Matige buien', icon: 'rain' },
  82: { text: 'Hevige buien', icon: 'extreme-rain' },
  95: { text: 'Onweer', icon: 'thunderstorms' },
  96: { text: 'Onweer & hagel', icon: 'thunderstorms-rain' },
  99: { text: 'Zwaar onweer', icon: 'extreme-thunderstorms' }
};
const iconUrl = name => `https://cdn.jsdelivr.net/gh/basmilius/weather-icons/production/fill/all/${name}.svg`;

function refreshRadar() {
  const img = document.getElementById('radar-img');
  const base = 'https://image.buienradar.nl/2.0/image/animation/RadarMapRainNL?height=512&width=550&renderBackground=True&renderBranding=False&renderText=True';
  img.src = `${base}&t=${Date.now()}`;
}
document.getElementById('radar-refresh-btn').addEventListener('click', refreshRadar);

let lastForecastFetch = 0;
async function loadOpenMeteo(lat, lon) {
  const now = Date.now();
  if (now - lastForecastFetch < 10 * 60 * 1000) return;
  lastForecastFetch = now;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,surface_pressure&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&forecast_days=7&timezone=auto`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.current) {
      const c = data.current;
      const w = WEATHER_ICONS[c.weather_code] || { text: 'Onbekend', icon: 'not-available' };
      document.getElementById('cur-icon').src = iconUrl(w.icon);
      document.getElementById('cur-temp').textContent = `Verwacht: ${c.temperature_2m.toFixed(1)}°C`;
      document.getElementById('actueel-temp-badge').textContent = `${c.temperature_2m.toFixed(1)}°C`;
      document.getElementById('cur-desc').textContent = w.text;
      document.getElementById('cur-feels').textContent = `Gevoelstemp: ${c.apparent_temperature.toFixed(1)}°C`;
      document.getElementById('cur-hum').textContent = `${c.relative_humidity_2m}%`;
      document.getElementById('cur-wind').textContent = `${Math.round(c.wind_speed_10m)} km/u`;
      document.getElementById('cur-press').textContent = `${Math.round(c.surface_pressure)} hPa`;
    }

    if (data.daily && data.daily.uv_index_max) {
      document.getElementById('cur-uv').textContent = data.daily.uv_index_max[0]?.toFixed(1) ?? '—';
    }

    // Komende 12 uur
    if (data.hourly && data.hourly.time) {
      const curHourIso = new Date().toISOString().slice(0, 13);
      let startIdx = data.hourly.time.findIndex(t => t.slice(0, 13) >= curHourIso);
      if (startIdx < 0) startIdx = 0;
      const maxRain3h = Math.max(...data.hourly.precipitation_probability.slice(startIdx, startIdx + 3).map(v => v ?? 0));
      const radarBadge = document.getElementById('radar-rain-badge');
      radarBadge.textContent = maxRain3h >= 30 ? `🌧️ Neerslag (${maxRain3h}%)` : '☀️ Geen neerslag';
      radarBadge.style.color = maxRain3h >= 30 ? 'var(--warn)' : 'var(--ok)';

      const t0 = Math.round(data.hourly.temperature_2m[startIdx] ?? 0);
      const t5 = Math.round(data.hourly.temperature_2m[startIdx + 5] ?? t0);
      const diff5 = t5 - t0;
      document.getElementById('hourly-trend-badge').textContent = `${t0}° (${diff5 >= 0 ? '+' : ''}${diff5}° / 5u)`;

      const strip = document.getElementById('hourly-strip');
      strip.innerHTML = data.hourly.time.slice(startIdx, startIdx + 12).map((t, i) => {
        const idx = startIdx + i;
        const w = WEATHER_ICONS[data.hourly.weather_code[idx]] || { icon: 'not-available' };
        const rain = data.hourly.precipitation_probability[idx] ?? 0;
        return `
          <div class="hour-item">
            <div class="hour-time">${t.slice(11, 16)}</div>
            <img class="hour-icon" src="${iconUrl(w.icon)}" alt="">
            <div class="hour-temp">${Math.round(data.hourly.temperature_2m[idx])}°</div>
            <div class="hour-rain">💧 ${rain}%</div>
          </div>`;
      }).join('');
    }

    // 7-daagse voorspelling
    if (data.daily && data.daily.time) {
      const daysCount = data.daily.time.length;
      const maxTemps = data.daily.temperature_2m_max;
      const minTemps = data.daily.temperature_2m_min;
      const rainProbs = data.daily.precipitation_probability_max;

      const avgMax = Math.round(maxTemps.reduce((sum, v) => sum + v, 0) / daysCount);
      const avgMin = Math.round(minTemps.reduce((sum, v) => sum + v, 0) / daysCount);
      const rainDays = rainProbs.filter(r => (r ?? 0) > 0).length;

      const badge = document.getElementById('daily-trend-badge');
      if (badge) {
        badge.innerHTML = `<span class="day-rain">💧 ${rainDays}</span><span class="day-temps" style="margin-left: 12px;">🌡️ ${avgMax}° <span class="day-min">/ ${avgMin}°</span></span>`;
      }

      const list = document.getElementById('daily-list');
      list.innerHTML = data.daily.time.map((d, i) => {
        const dt = new Date(d + 'T12:00:00');
        const dayName = i === 0 ? 'Vandaag' : dt.toLocaleDateString('nl-BE', { weekday: 'short', day: 'numeric', month: 'short' });
        const w = WEATHER_ICONS[data.daily.weather_code[i]] || { text: 'Onbekend', icon: 'not-available' };
        const maxT = Math.round(data.daily.temperature_2m_max[i]);
        const minT = Math.round(data.daily.temperature_2m_min[i]);
        const rain = data.daily.precipitation_probability_max[i] ?? 0;
        return `
          <div class="day-row">
            <div class="day-name">${dayName}</div>
            <img class="day-icon" src="${iconUrl(w.icon)}" alt="${w.text}">
            <div class="day-desc">${w.text}</div>
            <div class="day-right">
              <span class="day-rain">💧 ${rain}%</span>
              <span class="day-temps">${maxT}° <span class="day-min">/ ${minT}°</span></span>
            </div>
          </div>`;
      }).join('');
    }
  } catch (e) {
    console.error('Open-Meteo fout:', e);
  }
}

async function refresh() {
  const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
  try {
    const list = await fetchAllStates();
    const map = {};
    list.forEach(x => { if (x && x.entity_id) map[x.entity_id] = x; });

    pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
    document.getElementById('status-sub').textContent = 'Weer & Buienradar actief';

    const home = map['zone.home']?.attributes;
    const lat = home?.latitude ?? 51.0543;
    const lon = home?.longitude ?? 3.7174;
    const rawLoc = home?.friendly_name || 'Thuis';
    // loc-badge vervangen door actueel-temp-badge
    const cityEl = document.getElementById('cur-loc-city');
    const countryEl = document.getElementById('cur-loc-country');
    const geoKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (window._geoCacheKey !== geoKey) {
      window._geoCacheKey = geoKey;
      fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=nl`)
        .then(r => r.ok ? r.json() : null)
        .then(geo => {
          if (!geo) return;
          const city = geo.city || geo.locality || rawLoc;
          const country = geo.countryName || '';
          if (cityEl) cityEl.textContent = city;
          if (countryEl) countryEl.textContent = country;
          // loc-badge verwijderd
        })
        .catch(() => {
          if (cityEl) cityEl.textContent = rawLoc;
        });
    }

    // Toon gemiddelde van lokale buitentemperatuursensoren in linker kolom
    const extVals = [
      parseFloat(map['sensor.living_outside_temperature']?.state),
      parseFloat(map['sensor.buitenlicht_sensor_temperature']?.state)
    ].filter(v => !isNaN(v));
    const fcEl = document.getElementById('cur-loc-forecast');
    if (fcEl) {
      if (extVals.length > 0) {
        const avgTemp = extVals.reduce((a, b) => a + b, 0) / extVals.length;
        fcEl.textContent = `Gemeten: ${avgTemp.toFixed(1)}°C`;
        document.getElementById('actueel-temp-badge').textContent = `${avgTemp.toFixed(1)}°C`;
      } else {
        fcEl.textContent = 'Gemeten: —°C';
      }
    }

    // Herstel originele lokale buitentemperatuur in rechtse kolom indien beschikbaar
    const extTemp = map['sensor.thuis_outdoor_temperature']?.state;
    if (extTemp && !isNaN(parseFloat(extTemp))) {
      document.getElementById('cur-temp').textContent = `Verwacht: ${parseFloat(extTemp).toFixed(1)}°C`;
    }

    // Zon op / onder
    const sun = map['sun.sun']?.attributes;
    if (sun?.next_rising) {
      document.getElementById('sun-rise').textContent = new Date(sun.next_rising).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
    }
    if (sun?.next_setting) {
      document.getElementById('sun-set').textContent = new Date(sun.next_setting).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
    }

    loadOpenMeteo(lat, lon);
  } catch (e) {
    pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
    document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
  }
}

refresh();
refreshRadar();
setInterval(refresh, 30000);
setInterval(refreshRadar, 5 * 60 * 1000);
