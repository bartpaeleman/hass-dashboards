const HA_URL = window.location.origin.startsWith('http') && window.location.hostname !== '' && window.location.hostname !== 'localhost'
  ? window.location.origin : 'http://192.168.0.220:8123';
const THEME_KEY = 'hass_dashboard_theme';
const MANUAL_TOKEN_KEY = 'hass_manual_token';
const DEFAULT_THRESHOLD = 7;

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

const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const MONTHS_FULL = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const DAYS_NL = ['Zondag', 'Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag'];

function getEasterDate(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

const MONTH_MAP = { januari: 1, februari: 2, maart: 3, april: 4, mei: 5, juni: 6, juli: 7, augustus: 8, september: 9, oktober: 10, november: 11, december: 12 };
const DAY_MAP = { zondag: 0, maandag: 1, dinsdag: 2, woensdag: 3, donderdag: 4, vrijdag: 5, zaterdag: 6 };

function resolvePatternDate(raw, year) {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();
  // 1. Relatief t.o.v. anker: pasen, pasen+1, pasen-2, kerstmis+1, nieuwjaar+0, sinterklaas-1
  const relM = s.match(/^(pasen|kerstmis|nieuwjaar|sinterklaas)([+-]\d+)?$/);
  if (relM) {
    const anchor = relM[1];
    const offset = relM[2] ? parseInt(relM[2], 10) : 0;
    let base;
    if (anchor === 'pasen') base = getEasterDate(year);
    else if (anchor === 'kerstmis') base = new Date(year, 11, 25);
    else if (anchor === 'nieuwjaar') base = new Date(year, 0, 1);
    else if (anchor === 'sinterklaas') base = new Date(year, 11, 6);
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    return d;
  }
  // 2. Xe weekdag van maand: mei-zondag-2
  const nthM = s.match(/^([a-z]+)-([a-z]+)-([1-4])$/);
  if (nthM && MONTH_MAP[nthM[1]] && DAY_MAP[nthM[2]] !== undefined) {
    const mo = MONTH_MAP[nthM[1]] - 1;
    const wd = DAY_MAP[nthM[2]];
    const n = parseInt(nthM[3], 10);
    const first = new Date(year, mo, 1);
    const diff = (wd - first.getDay() + 7) % 7;
    return new Date(year, mo, 1 + diff + (n - 1) * 7);
  }
  return null;
}

function parseDateParts(raw) {
  if (!raw) return null;
  const clean = String(raw).trim().split('T')[0];
  let m = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return { y: parseInt(m[1], 10), m: parseInt(m[2], 10), d: parseInt(m[3], 10) };
  m = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) return { y: parseInt(m[3], 10), m: parseInt(m[2], 10), d: parseInt(m[1], 10) };
  m = clean.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (m) return { y: 1900, m: parseInt(m[1], 10), d: parseInt(m[2], 10) };
  return null;
}

function formatDate(parts) {
  if (!parts || parts.m < 1 || parts.m > 12 || parts.d < 1 || parts.d > 31) return 'Onbekend';
  return `${parts.d} ${MONTHS[parts.m - 1]}${parts.y > 1901 ? ' ' + parts.y : ' (onbekend jaar)'}`;
}

function parseBool(val, fallback) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'boolean') return val;
  const s = String(val).trim().toLowerCase();
  if (['true', 'ja', 'yes', '1', 'waar'].includes(s)) return true;
  if (['false', 'nee', 'no', '0', 'onwaar'].includes(s)) return false;
  return fallback;
}

function parseCSVLine(line, sep) {
  const res = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === sep && !inQuotes) {
      res.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  res.push(cur.trim());
  return res;
}

function parseCSV(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() !== '');
  if (lines.length < 2) return [];
  const headerLine = lines[0];
  const sep = (headerLine.split(';').length >= headerLine.split(',').length && headerLine.includes(';')) ? ';' : ',';
  const headers = parseCSVLine(headerLine, sep).map(h => h.toLowerCase().trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCSVLine(lines[i], sep);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = vals[idx] !== undefined ? vals[idx] : ''; });
    rows.push(obj);
  }
  return rows;
}

async function loadCalendarData() {
  const resCsv = await fetch(`assets/kalender.csv?t=${Date.now()}`, { cache: 'no-store' });
  if (!resCsv.ok) throw new Error(`assets/kalender.csv niet gevonden (HTTP ${resCsv.status})`);
  const text = await resCsv.text();
  return parseCSV(text);
}

function computeEvent(raw, rawIndex) {
  const name = (raw.naam || raw.name || '').trim();
  if (!name) return null;

  const typeRaw = (raw.type || raw.categorie || 'speciaal').trim().toLowerCase();
  const isBirthday = ['verjaardag', 'birthday'].includes(typeRaw);
  const isWedding = ['huwelijk', 'huwelijksverjaardag', 'wedding'].includes(typeRaw);
  const isOneTime = ['eenmalig', 'eenmalig event', 'onetime', 'one-time', 'event'].includes(typeRaw);
  const recurring = parseBool(raw.herhalend ?? raw.recurring, !isOneTime);

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const patternCheck = resolvePatternDate(raw.datum || raw.date, today.getFullYear());
  let targetDate;
  let parts;
  let isPattern = false;

  if (patternCheck) {
    isPattern = true;
    targetDate = patternCheck;
    if (targetDate < today) {
      targetDate = resolvePatternDate(raw.datum || raw.date, today.getFullYear() + 1);
    }
    parts = { y: targetDate.getFullYear(), m: targetDate.getMonth() + 1, d: targetDate.getDate() };
  } else {
    parts = parseDateParts(raw.datum || raw.date);
    if (!parts) return null;
    if (recurring) {
      targetDate = new Date(today.getFullYear(), parts.m - 1, parts.d);
      if (targetDate < today) {
        targetDate = new Date(today.getFullYear() + 1, parts.m - 1, parts.d);
      }
    } else {
      targetDate = new Date(parts.y, parts.m - 1, parts.d);
    }
  }

  const daysNum = Math.round((targetDate - today) / 86400000);
  const years = (!isPattern && parts.y > 1901) ? (targetDate.getFullYear() - parts.y) : null;
  const thresholdVal = parseInt(raw.threshold ?? raw.drempel ?? raw.alarm_dagen, 10);
  const threshold = isNaN(thresholdVal) ? DEFAULT_THRESHOLD : thresholdVal;

  const nextDateStr = `${DAYS_NL[targetDate.getDay()]} ${targetDate.getDate()} ${MONTHS_FULL[targetDate.getMonth()]} ${targetDate.getFullYear()}`;

  return {
    rawIndex,
    name,
    type: isBirthday ? 'verjaardag' : isWedding ? 'huwelijk' : recurring ? 'speciaal' : 'eenmalig',
    isBirthday,
    isWedding,
    recurring,
    dateStr: formatDate(parts),
    nextDateStr,
    years,
    daysNum,
    threshold,
    icon: (raw.icoon || raw.icon || '').trim(),
    note: (raw.notitie || raw.note || raw.beschrijving || '').trim()
  };
}

const nextAvatarFallback = (img) => {
  const urls = JSON.parse(img.dataset.fallbacks || '[]');
  if (urls.length > 0) {
    img.src = urls.shift();
    img.dataset.fallbacks = JSON.stringify(urls);
  } else {
    img.style.display = 'none';
    img.nextElementSibling.style.display = 'inline';
  }
};
window.nextAvatarFallback = nextAvatarFallback;

function renderIco(i, fallback) {
  const ico = i.icon || fallback;
  if (!i.isBirthday) return `<span class="anniv-ico">${ico}</span>`;
  const origFirst = i.name.trim().split(/\s+/)[0];
  const rawFirst = origFirst.toLowerCase();
  const capFirst = rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1);
  const upperFirst = rawFirst.toUpperCase();
  const names = [...new Set([capFirst, origFirst, rawFirst, upperFirst])];
  const exts = ['png', 'PNG', 'jpg', 'JPG', 'jpeg', 'webp'];
  const urls = [];
  for (const n of names) {
    for (const ext of exts) {
      urls.push(`${HA_URL}/local/img/personen/${encodeURIComponent(n)}.${ext}`);
    }
  }
  const firstUrl = urls.shift();
  const fallbacksAttr = JSON.stringify(urls).replace(/"/g, '&quot;');
  return `<img class="anniv-avatar" src="${firstUrl}" data-fallbacks="${fallbacksAttr}" alt="${i.name}" onerror="window.nextAvatarFallback(this)"><span class="anniv-ico" style="display:none;">${ico}</span>`;
}

function buildMetaLines(i) {
  const l1 = `<strong>${i.nextDateStr}</strong>`;
  if (i.isBirthday) {
    const l2 = i.years !== null ? `Wordt <strong style="color:var(--info);">${i.years}</strong> jaar oud` : (i.note || 'Verjaardag');
    return `${l1}<br>${l2}`;
  }
  if (i.isWedding) {
    const l2 = i.years !== null ? `<strong style="color:var(--info);">${i.years}</strong> jaar getrouwd` : (i.note || 'Huwelijksverjaardag');
    return `${l1}<br>${l2}`;
  }
  const l2 = i.note ? i.note : (i.years !== null && i.years > 0 ? `<strong style="color:var(--info);">${i.years}</strong> jaar geleden` : 'Speciaal event');
  return `${l1}<br>${l2}`;
}

let rawRows = [];
let computedItems = [];
let activeFilter = 'all';
let isAdmin = false;

function renderAllGrid() {
  const filtered = computedItems.filter(i => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'verjaardag') return i.isBirthday;
    if (activeFilter === 'huwelijk') return i.isWedding;
    if (activeFilter === 'event') return !i.isBirthday && !i.isWedding;
    return true;
  });

  const grid = document.getElementById('all-grid');
  if (filtered.length === 0) {
    grid.innerHTML = '<div class="empty-msg">Geen events in deze categorie</div>';
    return;
  }

  grid.innerHTML = filtered.map(i => {
    const defaultIco = i.isBirthday ? '🎂' : i.isWedding ? '🎉' : i.recurring ? '⭐' : '📅';
    const when = i.daysNum < 0 ? `${Math.abs(i.daysNum)} d geleden` : i.daysNum === 0 ? 'Vandaag!' : i.daysNum === 1 ? 'Morgen' : `${i.daysNum} d`;
    const cls = i.daysNum === 0 ? 'today' : i.daysNum <= i.threshold ? 'soon' : '';
    const adminCls = isAdmin ? 'admin-clickable' : '';
    return `<div class="anniv-item type-${i.type} ${cls} ${adminCls}" data-raw-idx="${i.rawIndex}">
      <div class="anniv-left">${renderIco(i, defaultIco)}<div><div class="anniv-name">${i.name}</div><div class="anniv-meta">${buildMetaLines(i)}</div></div></div>
      <span class="days-badge">${when}</span>
    </div>`;
  }).join('');
}

document.getElementById('all-grid').addEventListener('click', (e) => {
  if (!isAdmin) return;
  const item = e.target.closest('.anniv-item[data-raw-idx]');
  if (!item) return;
  const idx = parseInt(item.dataset.rawIdx, 10);
  if (isNaN(idx)) return;
  renderManageList();
  window.editRow(idx);
  document.getElementById('manage-status').textContent = '';
  document.getElementById('manage-modal').classList.add('open');
});

document.getElementById('filter-bar').addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  activeFilter = btn.dataset.filter;
  renderAllGrid();
});

async function refresh() {
  const pill = document.getElementById('conn-pill'), dot = document.getElementById('conn-dot');
  try {
    rawRows = await loadCalendarData();
    pill.textContent = 'LIVE'; pill.classList.remove('error'); dot.style.background = 'var(--ok)';
    document.getElementById('status-sub').textContent = 'Bron: assets/kalender.csv';

    computedItems = rawRows
      .map(computeEvent)
      .filter(Boolean)
      .sort((a, b) => {
        if ((a.daysNum < 0) !== (b.daysNum < 0)) return a.daysNum < 0 ? 1 : -1;
        return a.daysNum - b.daysNum || a.name.localeCompare(b.name);
      });

    const bdayCount = computedItems.filter(i => i.isBirthday).length;
    const wedCount = computedItems.filter(i => i.isWedding).length;
    const otherCount = computedItems.length - bdayCount - wedCount;
    document.getElementById('total-count').innerHTML =
      `<span class="label-full"><span class="cnt-line">🎂 ${bdayCount} verjaardagen</span><span class="sep"> • </span><span class="cnt-line">🎉 ${wedCount} huwelijken</span><span class="sep"> • </span><span class="cnt-line">📅 ${otherCount} events</span></span>` +
      `<span class="label-short">🎂 ${bdayCount} • 🎉 ${wedCount} • 📅 ${otherCount}</span>`;

    const upcoming = computedItems.filter(i => i.daysNum >= 0 && i.daysNum <= i.threshold);
    const upWrap = document.getElementById('upcoming-wrap');

    if (upcoming.length === 0) {
      upWrap.innerHTML = '<div class="empty-msg">Geen aankomende events binnen de ingestelde thresholds</div>';
    } else {
      upWrap.innerHTML = `<div class="anniv-grid">${upcoming.map(i => {
        const defaultIco = i.daysNum === 0 ? '🎉' : i.isBirthday ? '🎂' : i.isWedding ? '💍' : i.recurring ? '⭐' : '📅';
        const when = i.daysNum === 0 ? 'Vandaag!' : i.daysNum === 1 ? 'Morgen' : i.daysNum === 2 ? 'Overmorgen' : `Over ${i.daysNum} d`;
        const cls = i.daysNum === 0 ? 'today' : 'soon';
        return `<div class="anniv-item type-${i.type} ${cls}">
          <div class="anniv-left">${renderIco(i, defaultIco)}<div><div class="anniv-name">${i.name}</div><div class="anniv-meta">${buildMetaLines(i)}</div></div></div>
          <span class="days-badge">${when}</span>
        </div>`;
      }).join('')}</div>`;
    }

    renderAllGrid();
  } catch (e) {
    pill.textContent = 'OFFLINE'; pill.classList.add('error'); dot.style.background = 'var(--alert)';
    document.getElementById('status-sub').textContent = `Fout: ${e.message}`;
  }
}

// --- Home Assistant Admin Check & Beheer Modal ---
function getAuthToken() {
  const manual = localStorage.getItem(MANUAL_TOKEN_KEY);
  if (manual) return manual;
  const stores = [localStorage];
  try { if (window.parent && window.parent.localStorage) stores.push(window.parent.localStorage); } catch (e) {}
  try { if (window.top && window.top.localStorage) stores.push(window.top.localStorage); } catch (e) {}
  for (const s of stores) {
    try {
      const raw = s.getItem('hassTokens');
      if (raw) {
        const p = JSON.parse(raw);
        if (p && p.access_token) return p.access_token;
      }
    } catch (e) {}
  }
  return null;
}

function showManageBtn() {
  isAdmin = true;
  document.getElementById('manage-btn').style.display = 'inline-block';
  renderAllGrid();
}

function checkHAAdmin() {
  // 1. Directe check via Home Assistant parent/top frame (werkt in Lovelace panels/iframes)
  try {
    const haEl = window.parent?.document?.querySelector('home-assistant') || window.top?.document?.querySelector('home-assistant');
    if (haEl && haEl.hass && haEl.hass.user) {
      if (haEl.hass.user.is_admin) showManageBtn();
      return;
    }
  } catch (e) {}

  // 2. Fallback via WebSocket auth/current_user met token
  const token = getAuthToken();
  if (!token) return;
  const wsUrl = HA_URL.replace(/^http/, 'ws') + '/api/websocket';
  try {
    const ws = new WebSocket(wsUrl);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'auth_required') {
        ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      } else if (msg.type === 'auth_ok') {
        ws.send(JSON.stringify({ id: 1, type: 'auth/current_user' }));
      } else if (msg.id === 1 && msg.success && msg.result) {
        if (msg.result.is_admin) showManageBtn();
        ws.close();
      } else if (msg.type === 'auth_invalid') {
        ws.close();
      }
    };
  } catch (e) {}
}

document.getElementById('token-reset-btn').addEventListener('click', () => {
  document.getElementById('token-error').style.display = 'none';
  document.getElementById('token-modal').classList.add('open');
});
document.getElementById('token-close-btn').addEventListener('click', () => {
  document.getElementById('token-modal').classList.remove('open');
});
document.getElementById('token-save-btn').addEventListener('click', () => {
  const val = document.getElementById('token-input').value.trim();
  if (!val) return;
  localStorage.setItem(MANUAL_TOKEN_KEY, val);
  document.getElementById('token-input').value = '';
  document.getElementById('token-modal').classList.remove('open');
  checkHAAdmin();
});

function renderManageList() {
  const list = document.getElementById('manage-list');
  if (rawRows.length === 0) {
    list.innerHTML = '<div class="empty-msg">Geen events in lijst</div>';
    return;
  }
  const activeIdx = parseInt(document.getElementById('edit-index').value, 10);
  const sorted = rawRows
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => (a.r.naam || '').localeCompare(b.r.naam || '', 'nl', { sensitivity: 'base' }));

  list.innerHTML = sorted.map(({ r, idx }) => `
    <div class="manage-row ${idx === activeIdx ? 'editing' : ''}" data-idx="${idx}">
      <div><strong>${r.naam || ''}</strong> <span style="opacity:0.7;">(${r.datum || ''} • ${r.type || 'speciaal'})</span></div>
      <div class="manage-row-actions">
        <button type="button" onclick="window.editRow(${idx})">✏️</button>
        <button type="button" class="btn-danger" onclick="window.deleteRow(${idx})">🗑️</button>
      </div>
    </div>
  `).join('');

  const activeEl = list.querySelector('.manage-row.editing');
  if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
}

const fDayEl = document.getElementById('f-day');
for (let d = 1; d <= 31; d++) {
  const v = String(d).padStart(2, '0');
  const opt = document.createElement('option');
  opt.value = v; opt.textContent = d;
  fDayEl.appendChild(opt);
}
document.getElementById('f-year').value = new Date().getFullYear();

function updateDateModeUI() {
  const mode = document.getElementById('f-datum-mode').value;
  document.getElementById('f-fixed-wrap').style.display = mode === 'fixed' ? 'flex' : 'none';
  document.getElementById('f-rel-wrap').style.display = mode === 'rel' ? 'flex' : 'none';
  document.getElementById('f-nth-wrap').style.display = mode === 'nth' ? 'flex' : 'none';
}
document.getElementById('f-datum-mode').addEventListener('change', updateDateModeUI);

window.editRow = (idx) => {
  const r = rawRows[idx];
  if (!r) return;
  document.getElementById('edit-index').value = idx;
  document.getElementById('f-naam').value = r.naam || '';
  const dStr = (r.datum || '').trim().toLowerCase();
  const relM = dStr.match(/^(pasen|kerstmis|nieuwjaar|sinterklaas)([+-]\d+)?$/);
  const nthM = dStr.match(/^([a-z]+)-([a-z]+)-([1-4])$/);
  if (relM) {
    document.getElementById('f-datum-mode').value = 'rel';
    document.getElementById('f-rel-anchor').value = relM[1];
    document.getElementById('f-rel-days').value = relM[2] ? parseInt(relM[2], 10) : 0;
  } else if (nthM && MONTH_MAP[nthM[1]] && DAY_MAP[nthM[2]] !== undefined) {
    document.getElementById('f-datum-mode').value = 'nth';
    document.getElementById('f-nth-month').value = nthM[1];
    document.getElementById('f-nth-day').value = nthM[2];
    document.getElementById('f-nth-num').value = nthM[3];
  } else {
    document.getElementById('f-datum-mode').value = 'fixed';
    const p = parseDateParts(r.datum);
    if (p) {
      document.getElementById('f-day').value = String(p.d).padStart(2, '0');
      document.getElementById('f-month').value = String(p.m).padStart(2, '0');
      document.getElementById('f-year').value = p.y > 1901 ? p.y : new Date().getFullYear();
    }
  }
  updateDateModeUI();
  document.getElementById('f-type').value = r.type || 'speciaal';
  document.getElementById('f-threshold').value = r.threshold || '7';
  document.getElementById('f-icoon').value = r.icoon || '';
  document.getElementById('f-notitie').value = r.notitie || '';
  document.getElementById('f-submit-btn').textContent = '💾 Bijwerken';
  document.getElementById('f-delete-btn').style.display = 'inline-block';
  document.getElementById('f-cancel-btn').style.display = 'inline-block';
  renderManageList();
};

window.deleteRow = (idx) => {
  const activeIdx = parseInt(document.getElementById('edit-index').value, 10);
  rawRows.splice(idx, 1);
  if (activeIdx === idx) {
    document.getElementById('f-cancel-btn').click();
  } else {
    if (activeIdx > idx) document.getElementById('edit-index').value = activeIdx - 1;
    renderManageList();
  }
};

document.getElementById('f-delete-btn').addEventListener('click', () => {
  const idx = parseInt(document.getElementById('edit-index').value, 10);
  if (idx >= 0) window.deleteRow(idx);
});

document.getElementById('f-cancel-btn').addEventListener('click', () => {
  document.getElementById('event-form').reset();
  document.getElementById('edit-index').value = '-1';
  document.getElementById('f-datum-mode').value = 'fixed';
  updateDateModeUI();
  document.getElementById('f-submit-btn').textContent = '➕ Toevoegen';
  document.getElementById('f-delete-btn').style.display = 'none';
  document.getElementById('f-cancel-btn').style.display = 'none';
  renderManageList();
});

document.getElementById('event-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const idx = parseInt(document.getElementById('edit-index').value, 10);
  const typeVal = document.getElementById('f-type').value;
  const mode = document.getElementById('f-datum-mode').value;
  let datumVal = `${document.getElementById('f-year').value || new Date().getFullYear()}-${document.getElementById('f-month').value}-${document.getElementById('f-day').value}`;
  if (mode === 'rel') {
    const anchor = document.getElementById('f-rel-anchor').value;
    const days = parseInt(document.getElementById('f-rel-days').value || '0', 10);
    datumVal = days === 0 ? anchor : `${anchor}${days > 0 ? '+' : ''}${days}`;
  } else if (mode === 'nth') {
    const mo = document.getElementById('f-nth-month').value;
    const wd = document.getElementById('f-nth-day').value;
    const num = document.getElementById('f-nth-num').value;
    datumVal = `${mo}-${wd}-${num}`;
  }
  const row = {
    naam: document.getElementById('f-naam').value.trim(),
    datum: datumVal,
    type: typeVal,
    herhalend: (mode === 'fixed' && typeVal === 'eenmalig') ? 'false' : 'true',
    threshold: document.getElementById('f-threshold').value || '7',
    icoon: document.getElementById('f-icoon').value.trim(),
    notitie: document.getElementById('f-notitie').value.trim()
  };
  if (idx >= 0) rawRows[idx] = row;
  else rawRows.push(row);
  document.getElementById('f-cancel-btn').click();
  renderManageList();
});

function buildCSVContent() {
  const esc = (v) => {
    const s = String(v ?? '');
    return (s.includes(';') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = 'naam;datum;type;herhalend;threshold;icoon;notitie';
  const lines = rawRows.map(r => [r.naam, r.datum, r.type, r.herhalend ?? 'true', r.threshold ?? '7', r.icoon ?? '', r.notitie ?? ''].map(esc).join(';'));
  return [header, ...lines].join('\n') + '\n';
}

document.getElementById('download-csv-btn').addEventListener('click', () => {
  const blob = new Blob([buildCSVContent()], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'kalender.csv';
  a.click();
});

document.getElementById('save-ha-btn').addEventListener('click', async () => {
  const statusEl = document.getElementById('manage-status');
  const token = getAuthToken();
  if (!token) { statusEl.textContent = '❌ Geen Home Assistant token gevonden.'; return; }
  statusEl.textContent = '⏳ Opslaan naar Home Assistant...';
  try {
    const csvText = buildCSVContent();
    const contentB64 = btoa(unescape(encodeURIComponent(csvText)));
    const res = await fetch(`${HA_URL}/api/services/shell_command/save_kalender_csv`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: csvText, content_b64: contentB64 })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    statusEl.textContent = '✅ Opgeslagen in Home Assistant!';
    refresh();
  } catch (e) {
    statusEl.textContent = `❌ Opslaan mislukt (${e.message}). Gebruik Download CSV als alternatief.`;
  }
});

document.getElementById('manage-btn').addEventListener('click', () => {
  renderManageList();
  document.getElementById('manage-status').textContent = '';
  document.getElementById('manage-modal').classList.add('open');
});
document.getElementById('manage-close-btn').addEventListener('click', () => {
  document.getElementById('manage-modal').classList.remove('open');
});

refresh();
checkHAAdmin();
setInterval(refresh, 60000);
