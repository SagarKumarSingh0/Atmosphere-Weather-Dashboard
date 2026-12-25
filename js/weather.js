/**
 * Weather Module — Live Open-Meteo Forecast, Air Quality & Geocoding Integration
 * FIXED: Search autocomplete, error handling, null-safe rendering
 */
const WeatherApp = (() => {
  const DEFAULT_LOCATION = {
    name: 'New Delhi',
    country: 'India',
    admin1: 'Delhi',
    latitude: 28.6139,
    longitude: 77.2090,
  };

  let state = {
    unit: localStorage.getItem('wd_unit') || 'C',
    location: JSON.parse(localStorage.getItem('wd_last_location') || 'null') || DEFAULT_LOCATION,
    weatherData: null,
    aqiData: null,
    clockTimer: null,
  };

  let charts = {
    temperature: null,
    humidity: null,
    comparison: null,
  };

  // WMO Weather Code Mapping
  const WMO_CODES = {
    0: { label: 'Clear Sky', mood: 'sunny', icon: 'sun' },
    1: { label: 'Mainly Clear', mood: 'sunny', icon: 'sun-cloud' },
    2: { label: 'Partly Cloudy', mood: 'cloudy', icon: 'sun-cloud' },
    3: { label: 'Overcast', mood: 'cloudy', icon: 'cloud' },
    45: { label: 'Foggy', mood: 'cloudy', icon: 'fog' },
    48: { label: 'Rime Fog', mood: 'cloudy', icon: 'fog' },
    51: { label: 'Light Drizzle', mood: 'rainy', icon: 'rain' },
    53: { label: 'Moderate Drizzle', mood: 'rainy', icon: 'rain' },
    55: { label: 'Dense Drizzle', mood: 'rainy', icon: 'rain' },
    61: { label: 'Light Rain', mood: 'rainy', icon: 'rain' },
    63: { label: 'Moderate Rain', mood: 'rainy', icon: 'rain' },
    65: { label: 'Heavy Rain', mood: 'rainy', icon: 'rain' },
    66: { label: 'Freezing Rain', mood: 'snowy', icon: 'rain' },
    67: { label: 'Heavy Freezing Rain', mood: 'snowy', icon: 'rain' },
    71: { label: 'Light Snow', mood: 'snowy', icon: 'snow' },
    73: { label: 'Moderate Snow', mood: 'snowy', icon: 'snow' },
    75: { label: 'Heavy Snow', mood: 'snowy', icon: 'snow' },
    77: { label: 'Snow Grains', mood: 'snowy', icon: 'snow' },
    80: { label: 'Light Showers', mood: 'rainy', icon: 'rain' },
    81: { label: 'Rain Showers', mood: 'rainy', icon: 'rain' },
    82: { label: 'Violent Showers', mood: 'rainy', icon: 'rain' },
    85: { label: 'Snow Showers', mood: 'snowy', icon: 'snow' },
    86: { label: 'Heavy Snow Showers', mood: 'snowy', icon: 'snow' },
    95: { label: 'Thunderstorm', mood: 'thunderstorm', icon: 'thunder' },
    96: { label: 'Thunderstorm & Hail', mood: 'thunderstorm', icon: 'thunder' },
    99: { label: 'Severe Thunderstorm', mood: 'thunderstorm', icon: 'thunder' },
  };

  function getWmoInfo(code) {
    return WMO_CODES[code] || { label: 'Clear Sky', mood: 'sunny', icon: 'sun' };
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[m]));
  }

  function convertTemp(tempC) {
    if (tempC === null || tempC === undefined || Number.isNaN(tempC)) return '--';
    return state.unit === 'F' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
  }

  function formatWind(kmh) {
    if (kmh === null || kmh === undefined) return '--';
    if (state.unit === 'F') {
      return `${Math.round(kmh * 0.621371)} mph`;
    }
    return `${Math.round(kmh)} km/h`;
  }

  function degreesToCompass(deg) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return dirs[Math.round(deg / 45) % 8];
  }

  function getUvLabel(uv) {
    if (uv <= 2) return 'Low — Safe outdoors';
    if (uv <= 5) return 'Moderate — Shade advised';
    if (uv <= 7) return 'High — Use SPF 30+';
    if (uv <= 10) return 'Very High — Limit sun';
    return 'Extreme — Avoid peak sun';
  }

  function getAqiInfo(aqi) {
    if (aqi === null || aqi === undefined) return { value: '--', desc: 'Unavailable' };
    if (aqi <= 50) return { value: aqi, desc: 'Good — Clean air' };
    if (aqi <= 100) return { value: aqi, desc: 'Moderate — Acceptable' };
    if (aqi <= 150) return { value: aqi, desc: 'Unhealthy for Sensitive Groups' };
    if (aqi <= 200) return { value: aqi, desc: 'Unhealthy — Limit exertion' };
    if (aqi <= 300) return { value: aqi, desc: 'Very Unhealthy — Health alert' };
    return { value: aqi, desc: 'Hazardous — Stay indoors' };
  }

  function getHumidityDesc(h) {
    if (h < 30) return 'Dry air conditions';
    if (h <= 60) return 'Comfortable moisture';
    if (h <= 75) return 'Slightly humid';
    return 'High humidity';
  }

  function getWeatherSvg(type, isDay = 1) {
    if (type === 'sun' && !isDay) {
      return `<svg viewBox="0 0 64 64" fill="none">
        <path class="svg-float" d="M42.5 39.2A17 17 0 0 1 24.8 14.5 17 17 0 1 0 49.5 36.2a16.8 16.8 0 0 1-7 3Z" fill="#E2E8F0"/>
        <circle cx="46" cy="18" r="2" fill="#38BDF8"/>
        <circle cx="52" cy="25" r="1.5" fill="#8B5CF6"/>
      </svg>`;
    }
    switch (type) {
      case 'sun':
        return `<svg viewBox="0 0 64 64" fill="none">
          <g class="svg-spin-slow">
            <line x1="32" y1="6" x2="32" y2="13" stroke="#FBBF24" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="32" y1="51" x2="32" y2="58" stroke="#FBBF24" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="6" y1="32" x2="13" y2="32" stroke="#FBBF24" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="51" y1="32" x2="58" y2="32" stroke="#FBBF24" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="13.6" y1="13.6" x2="18.6" y2="18.6" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="45.4" y1="45.4" x2="50.4" y2="50.4" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="50.4" y1="13.6" x2="45.4" y2="18.6" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>
            <line x1="18.6" y1="45.4" x2="13.6" y2="50.4" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>
          </g>
          <circle cx="32" cy="32" r="13" fill="url(#sunGrad)"/>
          <defs><linearGradient id="sunGrad" x1="19" y1="19" x2="45" y2="45"><stop stop-color="#FDE047"/><stop offset="1" stop-color="#F97316"/></linearGradient></defs>
        </svg>`;
      case 'sun-cloud':
        return `<svg viewBox="0 0 64 64" fill="none">
          <circle cx="24" cy="24" r="10" fill="${isDay ? '#FBBF24' : '#CBD5E1'}"/>
          <path class="svg-float" d="M20 46h25a10 10 0 0 0 1-19.95A13 13 0 0 0 21.1 30 8.5 8.5 0 0 0 20 46Z" fill="#E2E8F0"/>
        </svg>`;
      case 'cloud':
      case 'fog':
        return `<svg viewBox="0 0 64 64" fill="none">
          <path class="svg-float" d="M18 45h28a10.5 10.5 0 0 0 1.2-20.93A14 14 0 0 0 20.5 27.5 9 9 0 0 0 18 45Z" fill="#CBD5E1"/>
          ${type === 'fog' ? '<line x1="14" y1="52" x2="50" y2="52" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>' : ''}
        </svg>`;
      case 'rain':
        return `<svg viewBox="0 0 64 64" fill="none">
          <path class="svg-float" d="M18 40h28a10 10 0 0 0 1-19.95A13.5 13.5 0 0 0 20.6 23.5 8.5 8.5 0 0 0 18 40Z" fill="#94A3B8"/>
          <line class="svg-rain-line" x1="22" y1="45" x2="19" y2="54" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
          <line class="svg-rain-line" style="animation-delay:0.3s" x1="32" y1="45" x2="29" y2="56" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
          <line class="svg-rain-line" style="animation-delay:0.6s" x1="42" y1="45" x2="39" y2="54" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
        </svg>`;
      case 'snow':
        return `<svg viewBox="0 0 64 64" fill="none">
          <path class="svg-float" d="M18 40h28a10 10 0 0 0 1-19.95A13.5 13.5 0 0 0 20.6 23.5 8.5 8.5 0 0 0 18 40Z" fill="#E2E8F0"/>
          <circle class="svg-rain-line" cx="22" cy="49" r="3" fill="#BAE6FD"/>
          <circle class="svg-rain-line" style="animation-delay:0.4s" cx="32" cy="53" r="3" fill="#E0F2FE"/>
          <circle class="svg-rain-line" style="animation-delay:0.8s" cx="42" cy="49" r="3" fill="#BAE6FD"/>
        </svg>`;
      case 'thunder':
        return `<svg viewBox="0 0 64 64" fill="none">
          <path class="svg-float" d="M18 39h28a10 10 0 0 0 1-19.95A13.5 13.5 0 0 0 20.6 22.5 8.5 8.5 0 0 0 18 39Z" fill="#64748B"/>
          <polygon points="34,37 25,49 32,49 29,59 41,45 34,45" fill="#FBBF24"/>
        </svg>`;
      default:
        return getWeatherSvg('sun', 1);
    }
  }

  function applyWeatherParticles(mood) {
    const container = document.getElementById('weatherParticles');
    if (!container) return;
    container.innerHTML = '';

    if (mood === 'rainy' || mood === 'thunderstorm') {
      const count = mood === 'thunderstorm' ? 42 : 28;
      for (let i = 0; i < count; i++) {
        const drop = document.createElement('span');
        drop.className = 'rain-drop';
        drop.style.left = `${Math.random() * 100}%`;
        drop.style.animationDuration = `${0.65 + Math.random() * 0.6}s`;
        drop.style.animationDelay = `${Math.random() * 1.5}s`;
        container.appendChild(drop);
      }
    } else if (mood === 'snowy') {
      for (let i = 0; i < 32; i++) {
        const flake = document.createElement('span');
        flake.className = 'snow-flake';
        const size = 3 + Math.random() * 5;
        flake.style.width = `${size}px`;
        flake.style.height = `${size}px`;
        flake.style.left = `${Math.random() * 100}%`;
        flake.style.animationDuration = `${4 + Math.random() * 5}s`;
        flake.style.animationDelay = `${Math.random() * 4}s`;
        container.appendChild(flake);
      }
    }
  }

  function setLoading(isLoading) {
    const skeleton = document.getElementById('heroSkeleton');
    const heroCard = document.getElementById('heroWeatherCard');
    if (isLoading) {
      skeleton?.classList.remove('hidden');
      heroCard?.classList.add('hidden');
      renderLoadingPlaceholders();
    } else {
      skeleton?.classList.add('hidden');
      heroCard?.classList.remove('hidden');
      heroCard?.classList.add('visible');
    }
  }

  function renderLoadingPlaceholders() {
    const hourlyEl = document.getElementById('hourlyForecastList');
    const fiveDayEl = document.getElementById('fiveDayGrid');
    if (hourlyEl) {
      hourlyEl.innerHTML = Array.from({ length: 8 })
        .map(() => `<div class="hourly-card"><div class="skeleton" style="width:46px;height:14px"></div><div class="skeleton" style="width:36px;height:36px;border-radius:50%"></div><div class="skeleton" style="width:40px;height:18px"></div></div>`)
        .join('');
    }
    if (fiveDayEl) {
      fiveDayEl.innerHTML = Array.from({ length: 5 })
        .map(() => `<div class="glass-card day-card"><div class="skeleton" style="width:70px;height:18px"></div><div class="skeleton" style="width:48px;height:48px;border-radius:50%"></div><div class="skeleton" style="width:100%;height:14px"></div></div>`)
        .join('');
    }
  }

  async function fetchWeather(loc) {
    state.location = loc;
    localStorage.setItem('wd_last_location', JSON.stringify(loc));
    document.getElementById('weatherErrorBanner')?.classList.add('hidden');
    setLoading(true);

    try {
      const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,visibility,uv_index,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max&timezone=auto&forecast_days=6`;
      const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.latitude}&longitude=${loc.longitude}&current=us_aqi`;

      const [weatherRes, aqiRes] = await Promise.all([
        fetch(forecastUrl),
        fetch(aqiUrl).catch(() => null),
      ]);

      if (!weatherRes.ok) throw new Error(`Weather API responded with status ${weatherRes.status}`);

      state.weatherData = await weatherRes.json();
      state.aqiData = aqiRes && aqiRes.ok ? await aqiRes.json() : null;

      renderAll();
      setLoading(false);
    } catch (err) {
      console.error('Weather fetch error:', err);
      setLoading(false);
      const banner = document.getElementById('weatherErrorBanner');
      const errText = document.getElementById('weatherErrorText');
      if (errText) errText.textContent = err.message || 'Unable to reach weather servers.';
      banner?.classList.remove('hidden');
    }
  }

  function updateLocalClock(timezone) {
    if (state.clockTimer) clearInterval(state.clockTimer);
    const el = document.getElementById('currentDateTime');
    if (!el) return;

    const tick = () => {
      try {
        const formatted = new Intl.DateTimeFormat('en-US', {
          timeZone: timezone || 'UTC',
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }).format(new Date());
        el.textContent = formatted;
      } catch {
        el.textContent = new Date().toLocaleString();
      }
    };

    tick();
    state.clockTimer = setInterval(tick, 30000);
  }

  function getCurrentHourIndex(hourlyTimes, currentTimeIso) {
    if (!hourlyTimes || !hourlyTimes.length) return 0;
    const prefix = (currentTimeIso || '').slice(0, 13);
    const idx = hourlyTimes.findIndex((t) => t.startsWith(prefix));
    return idx >= 0 ? idx : 0;
  }

  function renderAll() {
    if (!state.weatherData) return;
    renderHero();
    renderDetails();
    renderHourly();
    renderFiveDay();
    renderCharts();
  }

  function renderHero() {
    const { current, daily, hourly, timezone } = state.weatherData;
    const info = getWmoInfo(current.weather_code);

    document.documentElement.setAttribute('data-weather', info.mood);
    applyWeatherParticles(info.mood);

    const locParts = [state.location.name, state.location.country].filter(Boolean);
    const cityEl = document.getElementById('currentCity');
    if (cityEl) cityEl.textContent = locParts.join(', ');
    updateLocalClock(timezone);

    const condEl = document.getElementById('currentConditionText');
    if (condEl) condEl.textContent = info.label;

    const tempEl = document.getElementById('currentTemp');
    if (tempEl) tempEl.textContent = `${convertTemp(current.temperature_2m)}°`;

    const feelsEl = document.getElementById('feelsLikeTemp');
    if (feelsEl) feelsEl.textContent = `${convertTemp(current.apparent_temperature)}°${state.unit}`;

    const highEl = document.getElementById('todayHigh');
    if (highEl) highEl.textContent = `${convertTemp(daily.temperature_2m_max[0])}°`;

    const lowEl = document.getElementById('todayLow');
    if (lowEl) lowEl.textContent = `${convertTemp(daily.temperature_2m_min[0])}°`;

    const hourIdx = getCurrentHourIndex(hourly.time, current.time);
    const rainProb = hourly.precipitation_probability?.[hourIdx] ?? daily.precipitation_probability_max?.[0] ?? 0;
    const aqiVal = state.aqiData?.current?.us_aqi ?? null;
    const aqiInfo = getAqiInfo(aqiVal);

    const rainEl = document.getElementById('quickRainChance');
    if (rainEl) rainEl.textContent = `${rainProb}%`;

    const windEl = document.getElementById('quickWind');
    if (windEl) windEl.textContent = formatWind(current.wind_speed_10m);

    const humEl = document.getElementById('quickHumidity');
    if (humEl) humEl.textContent = `${current.relative_humidity_2m}%`;

    const aqiEl = document.getElementById('quickAqi');
    if (aqiEl) aqiEl.textContent = aqiVal !== null ? `${aqiVal} (${aqiInfo.desc.split('—')[0].trim()})` : 'N/A';

    const summaryEl = document.getElementById('weatherSummaryLine');
    if (summaryEl) {
      summaryEl.textContent = `Currently ${info.label.toLowerCase()} with winds at ${formatWind(current.wind_speed_10m)} from the ${degreesToCompass(current.wind_direction_10m)} and a ${rainProb}% chance of precipitation.`;
    }

    const iconEl = document.getElementById('currentWeatherIcon');
    if (iconEl) iconEl.innerHTML = getWeatherSvg(info.icon, current.is_day);
  }

  function renderDetails() {
    const { current, daily, hourly } = state.weatherData;
    const hourIdx = getCurrentHourIndex(hourly.time, current.time);
    const visMeters = hourly.visibility?.[hourIdx] ?? 10000;
    const visKm = (visMeters / 1000).toFixed(1);
    const uvCurrent = hourly.uv_index?.[hourIdx] ?? daily.uv_index_max?.[0] ?? 0;

    const formatClock = (iso) => {
      if (!iso) return '--:--';
      const timePart = iso.split('T')[1];
      if (!timePart) return '--:--';
      const [hStr, mStr] = timePart.split(':');
      const h = parseInt(hStr, 10);
      const suffix = h >= 12 ? 'PM' : 'AM';
      const hr12 = h % 12 || 12;
      return `${hr12}:${mStr} ${suffix}`;
    };

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

    set('detailHumidity', `${current.relative_humidity_2m}%`);
    set('detailHumidityDesc', getHumidityDesc(current.relative_humidity_2m));
    set('detailWind', formatWind(current.wind_speed_10m));
    set('detailWindDesc', `Direction: ${degreesToCompass(current.wind_direction_10m)} (${Math.round(current.wind_direction_10m)}°)`);
    set('detailPressure', `${Math.round(current.surface_pressure)} hPa`);
    set('detailPressureDesc', current.surface_pressure >= 1015 ? 'High pressure — Stable skies' : 'Lower pressure — Dynamic air');
    set('detailVisibility', state.unit === 'F' ? `${(visKm * 0.621371).toFixed(1)} mi` : `${visKm} km`);
    set('detailVisibilityDesc', visKm >= 10 ? 'Crystal clear view' : visKm >= 5 ? 'Moderate visibility' : 'Reduced haze or mist');
    set('detailUv', Number(uvCurrent).toFixed(1));
    set('detailUvDesc', getUvLabel(uvCurrent));
    set('detailSunrise', formatClock(daily.sunrise?.[0]));
    set('detailSunset', formatClock(daily.sunset?.[0]));

    const aqiVal = state.aqiData?.current?.us_aqi ?? null;
    const aqiInfo = getAqiInfo(aqiVal);
    set('detailAqi', aqiInfo.value);
    set('detailAqiDesc', aqiInfo.desc);
  }

  function renderHourly() {
    const { current, hourly } = state.weatherData;
    const startIdx = getCurrentHourIndex(hourly.time, current.time);
    const listEl = document.getElementById('hourlyForecastList');
    if (!listEl) return;

    const cards = [];
    for (let i = startIdx; i < Math.min(startIdx + 24, hourly.time.length); i++) {
      const iso = hourly.time[i];
      const hr = parseInt(iso.split('T')[1].split(':')[0], 10);
      const label = i === startIdx ? 'Now' : `${hr % 12 || 12} ${hr >= 12 ? 'PM' : 'AM'}`;
      const info = getWmoInfo(hourly.weather_code[i]);
      const rain = hourly.precipitation_probability?.[i] ?? 0;

      cards.push(`
        <div class="hourly-card ${i === startIdx ? 'now' : ''}">
          <span class="hourly-time">${label}</span>
          <div class="hourly-icon">${getWeatherSvg(info.icon, hourly.is_day?.[i] ?? 1)}</div>
          <span class="hourly-temp">${convertTemp(hourly.temperature_2m[i])}°</span>
          <span class="hourly-rain" title="Rain probability">💧 ${rain}%</span>
        </div>
      `);
    }
    listEl.innerHTML = cards.join('');
  }

  function renderFiveDay() {
    const { daily } = state.weatherData;
    const gridEl = document.getElementById('fiveDayGrid');
    if (!gridEl) return;

    const daysCount = Math.min(5, daily.time.length);
    const allMins = daily.temperature_2m_min.slice(0, daysCount);
    const allMaxs = daily.temperature_2m_max.slice(0, daysCount);
    const globalMin = Math.min(...allMins);
    const globalMax = Math.max(...allMaxs);
    const span = Math.max(1, globalMax - globalMin);

    const html = [];
    for (let i = 0; i < daysCount; i++) {
      const dateObj = new Date(`${daily.time[i]}T12:00:00`);
      const dayLabel = i === 0 ? 'Today' : dateObj.toLocaleDateString('en-US', { weekday: 'short' });
      const dateLabel = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const info = getWmoInfo(daily.weather_code[i]);

      const leftPct = ((daily.temperature_2m_min[i] - globalMin) / span) * 100;
      const widthPct = Math.max(14, ((daily.temperature_2m_max[i] - daily.temperature_2m_min[i]) / span) * 100);

      html.push(`
        <article class="glass-card day-card">
          <span class="day-name">${dayLabel}</span>
          <span class="day-date">${dateLabel}</span>
          <div class="day-icon">${getWeatherSvg(info.icon, 1)}</div>
          <span class="day-condition">${info.label}</span>
          <div class="day-temps">
            <span class="day-low">${convertTemp(daily.temperature_2m_min[i])}°</span>
            <div class="temp-bar-track">
              <div class="temp-bar-fill" style="left:${leftPct}%;width:${Math.min(100 - leftPct, widthPct)}%"></div>
            </div>
            <span class="day-high">${convertTemp(daily.temperature_2m_max[i])}°</span>
          </div>
        </article>
      `);
    }
    gridEl.innerHTML = html.join('');
  }

  function renderCharts() {
    if (typeof Chart === 'undefined' || !state.weatherData) return;

    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const textColor = isLight ? '#475569' : '#94A3B8';
    const gridColor = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(248, 250, 252, 0.08)';
    const unitBadge = document.getElementById('tempChartUnitBadge');
    if (unitBadge) unitBadge.textContent = `°${state.unit}`;

    const { current, hourly, daily } = state.weatherData;
    const startIdx = getCurrentHourIndex(hourly.time, current.time);

    const hourLabels = [];
    const hourTemps = [];
    const hourHumidity = [];

    for (let i = startIdx; i < Math.min(startIdx + 24, hourly.time.length); i += 2) {
      const hr = parseInt(hourly.time[i].split('T')[1].split(':')[0], 10);
      hourLabels.push(`${hr % 12 || 12}${hr >= 12 ? 'p' : 'a'}`);
      hourTemps.push(convertTemp(hourly.temperature_2m[i]));
      hourHumidity.push(hourly.relative_humidity_2m[i]);
    }

    const commonOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: textColor, usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          backgroundColor: isLight ? 'rgba(15,23,42,0.92)' : 'rgba(11,18,32,0.94)',
          titleColor: '#F8FAFC',
          bodyColor: '#E2E8F0',
          borderColor: 'rgba(56,189,248,0.35)',
          borderWidth: 1,
          padding: 10,
        },
      },
      scales: {
        x: { ticks: { color: textColor }, grid: { display: false } },
        y: { ticks: { color: textColor }, grid: { color: gridColor } },
      },
    };

    if (charts.temperature) charts.temperature.destroy();
    const tempCtx = document.getElementById('temperatureChart')?.getContext('2d');
    if (tempCtx) {
      const grad = tempCtx.createLinearGradient(0, 0, 0, 240);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
      charts.temperature = new Chart(tempCtx, {
        type: 'line',
        data: {
          labels: hourLabels,
          datasets: [{
            label: `Temperature (°${state.unit})`,
            data: hourTemps,
            borderColor: '#38BDF8',
            backgroundColor: grad,
            borderWidth: 2.5,
            tension: 0.4,
            fill: true,
            pointRadius: 3.5,
            pointBackgroundColor: '#38BDF8',
          }],
        },
        options: commonOptions,
      });
    }

    if (charts.humidity) charts.humidity.destroy();
    const humCtx = document.getElementById('humidityChart')?.getContext('2d');
    if (humCtx) {
      const grad = humCtx.createLinearGradient(0, 0, 0, 240);
      grad.addColorStop(0, 'rgba(139, 92, 246, 0.38)');
      grad.addColorStop(1, 'rgba(139, 92, 246, 0.02)');
      charts.humidity = new Chart(humCtx, {
        type: 'line',
        data: {
          labels: hourLabels,
          datasets: [{
            label: 'Humidity (%)',
            data: hourHumidity,
            borderColor: '#8B5CF6',
            backgroundColor: grad,
            borderWidth: 2.5,
            tension: 0.38,
            fill: true,
            pointRadius: 3.5,
            pointBackgroundColor: '#8B5CF6',
          }],
        },
        options: {
          ...commonOptions,
          scales: {
            ...commonOptions.scales,
            y: { ...commonOptions.scales.y, min: 0, max: 100 },
          },
        },
      });
    }

    if (charts.comparison) charts.comparison.destroy();
    const compCtx = document.getElementById('comparisonChart')?.getContext('2d');
    if (compCtx) {
      const dayLabels = daily.time.slice(0, 5).map((d, i) =>
        i === 0 ? 'Today' : new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
      );
      const highs = daily.temperature_2m_max.slice(0, 5).map(convertTemp);
      const lows = daily.temperature_2m_min.slice(0, 5).map(convertTemp);
      const rainOdds = daily.precipitation_probability_max.slice(0, 5);

      charts.comparison = new Chart(compCtx, {
        type: 'bar',
        data: {
          labels: dayLabels,
          datasets: [
            {
              label: `High (°${state.unit})`,
              data: highs,
              backgroundColor: 'rgba(56, 189, 248, 0.78)',
              borderRadius: 8,
              yAxisID: 'y',
            },
            {
              label: `Low (°${state.unit})`,
              data: lows,
              backgroundColor: 'rgba(139, 92, 246, 0.72)',
              borderRadius: 8,
              yAxisID: 'y',
            },
            {
              type: 'line',
              label: 'Rain Chance (%)',
              data: rainOdds,
              borderColor: '#F59E0B',
              backgroundColor: '#F59E0B',
              borderWidth: 2.5,
              tension: 0.35,
              yAxisID: 'y1',
            },
          ],
        },
        options: {
          ...commonOptions,
          scales: {
            x: commonOptions.scales.x,
            y: {
              position: 'left',
              ticks: { color: textColor },
              grid: { color: gridColor },
              title: { display: true, text: `Temp (°${state.unit})`, color: textColor },
            },
            y1: {
              position: 'right',
              min: 0,
              max: 100,
              ticks: { color: textColor },
              grid: { drawOnChartArea: false },
              title: { display: true, text: 'Rain (%)', color: textColor },
            },
          },
        },
      });
    }
  }

  // ============ FIXED SEARCH ============
function setupSearch() {
  const input = document.getElementById('citySearchInput');
  const clearBtn = document.getElementById('clearSearchBtn');
  const listEl = document.getElementById('autocompleteList');
  if (!input || !listEl) return;

  let debounceTimer = null;
  let selectedIndex = -1;
  let currentResults = [];

  function closeList() {
    listEl.classList.add('hidden');
    listEl.innerHTML = '';
    selectedIndex = -1;
    currentResults = [];
  }

  function selectCity(r) {
    if (!r) return;
    input.value = `${r.name}, ${r.country || ''}`.replace(/,\s*$/, '');
    closeList();
    fetchWeather({
      name: r.name,
      country: r.country || '',
      admin1: r.admin1 || '',
      latitude: r.latitude,
      longitude: r.longitude,
    });
  }

  function renderResults(results) {
    currentResults = results;
    selectedIndex = -1;

    if (!results.length) {
      listEl.innerHTML = `<li class="autocomplete-item"><span class="autocomplete-region">No matching cities found</span></li>`;
      listEl.classList.remove('hidden');
      return;
    }

    listEl.innerHTML = results
      .map(
        (r, idx) => `
        <li class="autocomplete-item" role="option" data-idx="${idx}">
          <span class="autocomplete-city">${escapeHtml(r.name)}</span>
          <span class="autocomplete-region">${escapeHtml([r.admin1, r.country].filter(Boolean).join(', '))}</span>
        </li>`
      )
      .join('');

    listEl.querySelectorAll('.autocomplete-item').forEach((item) => {
      item.addEventListener('mousedown', (e) => {
        // mousedown use kiya taaki blur se pehle click register ho
        e.preventDefault();
        const r = results[Number(item.dataset.idx)];
        if (r) selectCity(r);
      });
    });

    listEl.classList.remove('hidden');
  }

  async function searchCities(q) {
    listEl.innerHTML = `<li class="autocomplete-item"><span class="autocomplete-region">Searching...</span></li>`;
    listEl.classList.remove('hidden');

    try {
      const res = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const results = data.results || [];
      renderResults(results);
      return results;
    } catch (e) {
      console.error('Autocomplete error:', e);
      listEl.innerHTML = `<li class="autocomplete-item"><span class="autocomplete-region">Search failed — check internet / run via Live Server</span></li>`;
      listEl.classList.remove('hidden');
      return [];
    }
  }

  input.addEventListener('input', () => {
    const q = input.value.trim();
    clearBtn?.classList.toggle('hidden', q.length === 0);

    if (debounceTimer) clearTimeout(debounceTimer);

    if (q.length < 2) {
      closeList();
      return;
    }

    debounceTimer = setTimeout(() => searchCities(q), 280);
  });

  input.addEventListener('keydown', async (e) => {
    const items = listEl.querySelectorAll('.autocomplete-item[data-idx]');

    if (e.key === 'ArrowDown' && items.length) {
      e.preventDefault();
      selectedIndex = Math.min(selectedIndex + 1, items.length - 1);
    } else if (e.key === 'ArrowUp' && items.length) {
      e.preventDefault();
      selectedIndex = Math.max(selectedIndex - 1, 0);
    } else if (e.key === 'Escape') {
      closeList();
      return;
    } else if (e.key === 'Enter') {
      e.preventDefault();

      // 1) Agar dropdown me koi item selected hai to wo load karo
      if (selectedIndex >= 0 && currentResults[selectedIndex]) {
        selectCity(currentResults[selectedIndex]);
        return;
      }

      // 2) Agar dropdown me results hain to pehla result load karo
      if (currentResults.length > 0) {
        selectCity(currentResults[0]);
        return;
      }

      // 3) Warna direct search karo aur first result load karo
      const q = input.value.trim();
      if (q.length >= 2) {
        const results = await searchCities(q);
        if (results.length > 0) {
          selectCity(results[0]);
        }
      }
      return;
    } else {
      return;
    }

    items.forEach((it, i) => it.classList.toggle('selected', i === selectedIndex));
    items[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  });

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    clearBtn.classList.add('hidden');
    closeList();
    input.focus();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-box-wrapper')) {
      closeList();
    }
  });
}

  // ============ GEOLOCATION ============
  function setupGeolocation() {
    const btn = document.getElementById('locateMeBtn');
    if (!btn) return;

    btn.addEventListener('click', () => {
      if (!navigator.geolocation) {
        window.showToast?.('Geolocation is not supported by your browser.');
        return;
      }

      const span = btn.querySelector('span');
      const originalText = span.textContent;
      span.textContent = 'Locating...';
      btn.disabled = true;

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude, longitude } = pos.coords;
          let name = 'Current Location';
          let country = '';

          try {
            const revRes = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
            );
            if (revRes.ok) {
              const rev = await revRes.json();
              name = rev.city || rev.locality || rev.principalSubdivision || 'Current Location';
              country = rev.countryName || '';
            }
          } catch {
            // fallback
          }

          span.textContent = originalText;
          btn.disabled = false;
          fetchWeather({ name, country, latitude, longitude });
          window.showToast?.(`Updated weather for ${name}`);
        },
        (err) => {
          span.textContent = originalText;
          btn.disabled = false;
          window.showToast?.(err.code === 1 ? 'Location permission denied.' : 'Could not determine your location.');
        },
        { enableHighAccuracy: false, timeout: 10000 }
      );
    });
  }

  function setupUnitToggle() {
    const btnC = document.getElementById('unitC');
    const btnF = document.getElementById('unitF');

    const syncButtons = () => {
      btnC?.classList.toggle('active', state.unit === 'C');
      btnF?.classList.toggle('active', state.unit === 'F');
    };

    const setUnit = (unit) => {
      if (state.unit === unit) return;
      state.unit = unit;
      localStorage.setItem('wd_unit', unit);
      syncButtons();
      renderAll();
    };

    btnC?.addEventListener('click', () => setUnit('C'));
    btnF?.addEventListener('click', () => setUnit('F'));
    syncButtons();
  }

  function setupHourlyScrollControls() {
    const strip = document.getElementById('hourlyForecastList');
    document.getElementById('hourlyPrevBtn')?.addEventListener('click', () => {
      strip?.scrollBy({ left: -320, behavior: 'smooth' });
    });
    document.getElementById('hourlyNextBtn')?.addEventListener('click', () => {
      strip?.scrollBy({ left: 320, behavior: 'smooth' });
    });
  }

  function init() {
    setupSearch();
    setupGeolocation();
    setupUnitToggle();
    setupHourlyScrollControls();
    document.getElementById('retryWeatherBtn')?.addEventListener('click', () => fetchWeather(state.location));
    fetchWeather(state.location);
  }

  return { init, renderCharts };
})();