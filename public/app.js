// app.js — talks only to our own /api/* routes (never to WeatherAI directly),
// normalizes whatever shape comes back, and renders it.

const el = (id) => document.getElementById(id);

const state = {
  lastLat: null,
  lastLon: null,
  units: 'metric',
  days: 3,
  rawWeather: null,
};

// ---------- tiny helpers ----------

// Reads the first defined value found at any of several dot-paths.
// Used because a couple of WeatherAI's response fields aren't pinned down
// in the public docs (field names may vary by endpoint/version).
function pick(obj, paths, fallback = undefined) {
  for (const p of paths) {
    const val = p.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
    if (val !== undefined && val !== null) return val;
  }
  return fallback;
}

function round(n, d = 0) {
  if (typeof n !== 'number') return n;
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function showError(msg) {
  const existing = document.querySelector('.error-banner');
  if (existing) existing.remove();
  const banner = document.createElement('div');
  banner.className = 'error-banner';
  banner.textContent = msg;
  el('main').insertBefore(banner, el('hero'));
}
function clearError() {
  const existing = document.querySelector('.error-banner');
  if (existing) existing.remove();
}

async function getJSON(url) {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// ---------- weather condition -> icon ----------

const ICONS = {
  clear: `<circle cx="32" cy="32" r="14" fill="var(--sun)"/>
    <g stroke="var(--sun)" stroke-width="3" stroke-linecap="round">
      <line x1="32" y1="4" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="60"/>
      <line x1="4" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="60" y2="32"/>
      <line x1="11" y1="11" x2="17" y2="17"/><line x1="47" y1="47" x2="53" y2="53"/>
      <line x1="53" y1="11" x2="47" y2="17"/><line x1="17" y1="47" x2="11" y2="53"/>
    </g>`,
  cloud: `<ellipse cx="26" cy="38" rx="16" ry="12" fill="var(--muted)" opacity="0.5"/>
    <ellipse cx="40" cy="34" rx="14" ry="11" fill="var(--text)" opacity="0.85"/>`,
  rain: `<ellipse cx="30" cy="26" rx="16" ry="11" fill="var(--text)" opacity="0.85"/>
    <g stroke="var(--sky)" stroke-width="3" stroke-linecap="round">
      <line x1="22" y1="42" x2="18" y2="54"/><line x1="32" y1="42" x2="28" y2="54"/><line x1="42" y1="42" x2="38" y2="54"/>
    </g>`,
  storm: `<ellipse cx="30" cy="24" rx="16" ry="11" fill="var(--muted)" opacity="0.7"/>
    <polygon points="30,36 22,50 30,50 26,60 40,42 32,42 36,36" fill="var(--sun)"/>`,
  snow: `<ellipse cx="30" cy="24" rx="16" ry="11" fill="var(--text)" opacity="0.7"/>
    <g stroke="var(--frost)" stroke-width="2.5" stroke-linecap="round">
      <line x1="20" y1="42" x2="20" y2="54"/><line x1="14" y1="48" x2="26" y2="48"/>
      <line x1="34" y1="42" x2="34" y2="54"/><line x1="28" y1="48" x2="40" y2="48"/>
    </g>`,
  fog: `<g stroke="var(--muted)" stroke-width="4" stroke-linecap="round">
      <line x1="10" y1="24" x2="54" y2="24"/><line x1="6" y1="34" x2="58" y2="34"/>
      <line x1="12" y1="44" x2="52" y2="44"/>
    </g>`,
  wind: `<g stroke="var(--sky)" stroke-width="4" stroke-linecap="round" fill="none">
      <path d="M6 22 H40 a7 7 0 1 0 -6 -11"/>
      <path d="M6 34 H48 a7 7 0 1 1 -6 11"/>
      <path d="M6 46 H36"/>
    </g>`,
  night: `<path d="M40 10 A22 22 0 1 0 54 40 A17 17 0 0 1 40 10Z" fill="var(--sky)"/>`,
};

function iconFor(conditionRaw) {
  const c = (conditionRaw || '').toLowerCase();
  if (/storm|thunder/.test(c)) return ICONS.storm;
  if (/snow|sleet|blizzard/.test(c)) return ICONS.snow;
  if (/rain|drizzle|shower/.test(c)) return ICONS.rain;
  if (/fog|mist|haze/.test(c)) return ICONS.fog;
  if (/wind/.test(c)) return ICONS.wind;
  if (/night|clear.?night/.test(c)) return ICONS.night;
  if (/cloud|overcast/.test(c)) return ICONS.cloud;
  if (/clear|sun/.test(c)) return ICONS.clear;
  return ICONS.cloud;
}

// ---------- normalizing the WeatherAI payload ----------

function normalize(data, unitsRequested) {
  const current = data.current || data.current_conditions || data;

  const tempC = pick(current, ['temp_c', 'temperature_c', 'temp', 'temperature', 'main.temp']);
  const feelsC = pick(current, ['feels_like_c', 'feelslike_c', 'feels_like', 'apparent_temp']);
  const humidity = pick(current, ['humidity', 'main.humidity']);
  const windSpeed = pick(current, ['wind_kph', 'wind_speed', 'wind.speed', 'windspeed']);
  const windUnit = unitsRequested === 'imperial' ? 'mph' : 'kph';
  const condition = pick(current, ['condition', 'condition.text', 'summary', 'weather.0.main', 'sky', 'description'], 'Unknown');
  const aiSummary = pick(data, ['ai_summary', 'summary_ai', 'ai.summary', 'insight', 'ai_insight'], null);

  const place = pick(data, ['location.name', 'location.city', 'city', 'place', 'location.formatted'], null);
  const country = pick(data, ['location.country', 'country'], null);

  const dailyRaw = pick(data, ['daily', 'forecast.daily', 'forecast', 'days'], []);
  const daily = Array.isArray(dailyRaw)
    ? dailyRaw.map((d, i) => ({
        label: pick(d, ['date', 'day', 'dt_txt'], `Day ${i + 1}`),
        hi: pick(d, ['temp_max', 'high', 'max_temp', 'temp.max'], null),
        lo: pick(d, ['temp_min', 'low', 'min_temp', 'temp.min'], null),
        rainChance: pick(d, ['chance_of_rain', 'precip_chance', 'pop'], null),
        condition: pick(d, ['condition', 'condition.text', 'summary'], condition),
      }))
    : [];

  return {
    place,
    country,
    tempC,
    feelsC,
    humidity,
    windSpeed,
    windUnit,
    condition,
    aiSummary,
    daily,
  };
}

function dayLabel(raw, index) {
  if (typeof raw === 'string' && /\d{4}-\d{2}-\d{2}/.test(raw)) {
    const d = new Date(raw);
    if (!isNaN(d)) return d.toLocaleDateString(undefined, { weekday: 'short' });
  }
  if (index === 0) return 'Today';
  return typeof raw === 'string' ? raw.slice(0, 3) : `Day ${index + 1}`;
}

// ---------- rendering ----------

function renderWeather(data, unitsRequested) {
  const w = normalize(data, unitsRequested);
  state.rawWeather = data;

  el('heroEmpty').classList.add('hidden');
  el('heroContent').classList.remove('hidden');

  el('placeLabel').textContent = w.place
    ? `${w.place}${w.country ? ', ' + w.country : ''}`
    : `${state.lastLat}, ${state.lastLon}`;

  el('tempValue').textContent = w.tempC != null ? round(w.tempC) : '—';
  el('tempUnit').textContent = unitsRequested === 'imperial' ? '°F' : '°C';
  el('conditionText').textContent = w.condition || 'Conditions unavailable';
  el('conditionIcon').innerHTML = iconFor(w.condition);

  const metrics = [];
  if (w.feelsC != null) metrics.push({ label: 'Feels like', value: `${round(w.feelsC)}°` });
  if (w.humidity != null) metrics.push({ label: 'Humidity', value: `${w.humidity}%` });
  if (w.windSpeed != null) metrics.push({ label: 'Wind', value: `${round(w.windSpeed)} ${w.windUnit}` });
  el('metrics').innerHTML = metrics
    .map(
      (m) => `<div class="metric"><span class="metric-label">${m.label}</span><span class="metric-value">${m.value}</span></div>`
    )
    .join('') || '<p class="muted" style="grid-column:1/-1;">No extra metrics returned for this location.</p>';

  el('aiSummary').textContent =
    w.aiSummary || 'No AI summary was returned (it may be disabled, or unavailable on the current plan).';

  renderForecast(w.daily, unitsRequested);
}

function renderForecast(daily, unitsRequested) {
  const track = el('forecastTrack');
  if (!daily || !daily.length) {
    track.innerHTML = '<p class="muted placeholder">No day-by-day breakdown was returned for this request.</p>';
    return;
  }
  const visible = daily.slice(0, state.days);
  track.innerHTML = visible
    .map((d, i) => {
      const hi = d.hi != null ? `${round(d.hi)}°` : '--';
      const lo = d.lo != null ? `${round(d.lo)}°` : '--';
      const rain = d.rainChance != null ? `<div class="day-rain">💧 ${d.rainChance}%</div>` : '';
      return `<div class="day-card">
        <p class="day-name">${dayLabel(d.label, i)}</p>
        <svg viewBox="0 0 64 64">${iconFor(d.condition)}</svg>
        <div class="day-hi">${hi}</div>
        <div class="day-lo">${lo}</div>
        ${rain}
      </div>`;
    })
    .join('');
}

function renderUsage(data) {
  const used = pick(data, ['requests_used', 'used', 'usage.requests'], null);
  const limit = pick(data, ['requests_limit', 'limit', 'usage.limit'], null);
  const aiUsed = pick(data, ['ai_requests_used', 'ai_used'], null);
  const aiLimit = pick(data, ['ai_requests_limit', 'ai_limit'], null);
  const periodEnd = pick(data, ['period_end', 'billing_period_end', 'resets_at'], null);

  const rows = [];
  if (limit) {
    rows.push({ label: 'Requests', used: used ?? 0, limit });
  }
  if (aiLimit) {
    rows.push({ label: 'AI requests', used: aiUsed ?? 0, limit: aiLimit });
  }

  const body = el('usageBody');
  if (!rows.length) {
    body.innerHTML = '<p class="muted placeholder">Usage data unavailable — check your API key and plan.</p>';
    return;
  }

  body.innerHTML =
    rows
      .map((r) => {
        const pct = Math.min(100, Math.round((r.used / r.limit) * 100));
        return `<div class="usage-row">
          <span class="label">${r.label}</span>
          <div class="usage-bar-track"><div class="usage-bar-fill" style="width:${pct}%"></div></div>
          <span class="figure">${r.used.toLocaleString()} / ${r.limit.toLocaleString()}</span>
        </div>`;
      })
      .join('') +
    (periodEnd ? `<p class="usage-meta">Resets ${new Date(periodEnd).toLocaleString()}</p>` : '');
}

// ---------- data loading ----------

async function loadWeather(lat, lon, units) {
  clearError();
  state.lastLat = round(lat, 4);
  state.lastLon = round(lon, 4);
  state.units = units;
  try {
    const data = await getJSON(`/api/weather?lat=${lat}&lon=${lon}&days=7&units=${units}`);
    renderWeather(data, units);
  } catch (err) {
    showError(err.message);
  }
}

async function loadAutoLocation(units) {
  clearError();
  try {
    const data = await getJSON(`/api/auto-location?days=7&units=${units}`);
    const lat = pick(data, ['location.lat', 'lat'], null);
    const lon = pick(data, ['location.lon', 'lon'], null);
    if (lat != null) state.lastLat = round(lat, 4);
    if (lon != null) state.lastLon = round(lon, 4);
    state.units = units;
    renderWeather(data, units);
    if (lat != null) el('latInput').value = state.lastLat;
    if (lon != null) el('lonInput').value = state.lastLon;
  } catch (err) {
    showError(err.message);
  }
}

async function loadUsage() {
  try {
    const data = await getJSON('/api/usage');
    renderUsage(data);
  } catch (err) {
    el('usageBody').innerHTML = `<p class="muted placeholder">${err.message}</p>`;
  }
}

// ---------- wiring ----------

el('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const lat = parseFloat(el('latInput').value);
  const lon = parseFloat(el('lonInput').value);
  const units = el('unitsSelect').value;
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    showError('Enter a valid latitude and longitude (e.g. -1.2921, 36.8219).');
    return;
  }
  loadWeather(lat, lon, units);
});

el('locateBtn').addEventListener('click', () => {
  const units = el('unitsSelect').value;
  loadAutoLocation(units);
});

el('daysToggle').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-days]');
  if (!btn) return;
  [...el('daysToggle').children].forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  state.days = parseInt(btn.dataset.days, 10);
  if (state.rawWeather) renderForecast(normalize(state.rawWeather, state.units).daily, state.units);
});

el('refreshUsage').addEventListener('click', loadUsage);

// Initial load: try to auto-detect location by IP, and pull usage stats.
loadAutoLocation('metric');
loadUsage();
