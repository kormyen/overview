"use strict";

const HOUR_MS = 3600000;
const WAVE_BLEND_HOURS = 2;
const WEATHER_FIELDS = [
  "wind_speed_10m",
  "wind_direction_10m",
  "weather_code",
  "rain",
  "showers",
  "snowfall",
  "cloud_cover"
];

// Models can omit individual altitude layers. Total cover is still usable.
const CLOUD_FIELDS = ["cloud_cover_low", "cloud_cover_mid", "cloud_cover_high"];

// Index by instant. Convert to the selected wall clock only when building a dial.
function forecastRows({ hourly }) {
  if (!hourly?.time?.length || WEATHER_FIELDS.some((k) => hourly[k]?.length !== hourly.time.length))
    throw new Error("Incomplete forecast");
  return hourly.time.map((seconds, i) => {
    if (!Number.isFinite(seconds) || (i && seconds - hourly.time[i - 1] !== 3600))
      throw new Error("Invalid forecast time");
    const at = (key) => (Number.isFinite(hourly[key]?.[i]) ? hourly[key][i] : null);
    return {
      time: seconds * 1000,
      temperature: at("temperature_2m"),
      visibility: at("visibility"),
      directSun: at("direct_normal_irradiance"),
      gust: at("wind_gusts_10m"),
      speed: at("wind_speed_10m"),
      from: at("wind_direction_10m"),
      code: at("weather_code"),
      cloud: at("cloud_cover"),
      uv: at("uv_index"),
      low: at("cloud_cover_low"),
      mid: at("cloud_cover_mid"),
      high: at("cloud_cover_high"),
      rain: at("rain"),
      showers: at("showers"),
      snow: at("snowfall")
    };
  });
}

function hourlyRain(row) {
  return row?.rain == null && row?.showers == null ? null : (row.rain ?? 0) + (row.showers ?? 0);
}

function forecastHour(rows, i) {
  const row = rows[i];
  // Gust maxima and precipitation totals cover the hour ending at the reported timestamp.
  const end = rows[i + 1];
  return {
    ...row,
    gust: end?.gust ?? null,
    rain: hourlyRain(end),
    snow: end?.snow ?? null
  };
}

// Illustrative Auckland tide, anchored near the sample's first high water.
// Absolute time keeps the cycle continuous at midnight and across DST.
function demoSeaLevel(time) {
  const hours = (time - Date.UTC(2026, 11, 19, 14, 30)) / HOUR_MS;
  const phase = 2 * Math.PI * hours;
  return 1.15 * Math.cos(phase / 12.42) - .25 * Math.cos(phase / 12)
    + .08 * Math.cos(phase / 24);
}

function marineRows({hourly, latitude, longitude}, lat, lon) {
  if (!hourly?.time?.length || hourly.wave_height?.length !== hourly.time.length ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Incomplete wave forecast");
  // Do not show a distant offshore grid cell for an inland clock.
  const dx = ((longitude - lon + 540) % 360 - 180) * Math.cos(lat * Math.PI / 180);
  if (Math.hypot(dx, latitude - lat) * 111 > 50) return [];
  return hourly.time.map((seconds, i) => {
    if (!Number.isFinite(seconds) || (i && seconds - hourly.time[i - 1] !== 3600))
      throw new Error("Invalid wave forecast time");
    const height = hourly.wave_height[i];
    const level = hourly.sea_level_height_msl?.[i];
    const temperature = hourly.sea_surface_temperature?.[i];
    return {time: seconds * 1000, seaLevel: Number.isFinite(level) ? level : null,
      seaTemperature: Number.isFinite(temperature) ? temperature : null,
      height: Number.isFinite(height) && height >= 0 ? height : null};
  });
}

// Open-Meteo reports mean UV for the preceding hour. Interpolate between
// the centres of those intervals in absolute time, including across DST.
function uvAt(rows, time) {
  if (!rows?.length) return null;
  const position = (time - rows[0].time) / HOUR_MS + .5;
  const i = Math.floor(position), f = position - i;
  const a = rows[i]?.uv, b = rows[i + 1]?.uv;
  if (a == null || a < 0) return null;
  if (!f) return a;
  return b == null || b < 0 ? null : a + (b - a) * f;
}

function instantAt(rows, time, field) {
  if (!rows?.length) return null;
  const position = (time - rows[0].time) / HOUR_MS;
  const i = Math.floor(position), f = position - i;
  const a = rows[i]?.[field], b = rows[i + 1]?.[field];
  if (a == null || !f) return a ?? null;
  return b == null ? null : a + (b - a) * f;
}

// Use the selected local day, including both occurrences of a repeated hour.
// Do not label a partial day at either end of the forecast as a daily range.
function dailyReadings(rows, clock) {
  if (!rows?.length) return {};
  const localDay = time => Math.floor(+clockWallAt(clock, new Date(time)) / DAY_MS);
  const start = rows[0].time, end = rows[rows.length - 1].time;
  let missingTemp = localDay(start - HOUR_MS) >= clock.day || localDay(end + HOUR_MS) <= clock.day;
  let missingUV = localDay(start - 1.5 * HOUR_MS) >= clock.day || localDay(end + .5 * HOUR_MS) <= clock.day;
  let missingVis = missingTemp, missingRain = missingUV;
  let high, low, uv, uvLow, visHigh, visLow, rainHigh, rainLow;
  for (const row of rows) {
    if (Math.abs(row.time - clock.noon) > 14 * HOUR_MS) continue;
    if (localDay(row.time - HOUR_MS / 2) === clock.day) {
      const rain = hourlyRain(row);
      if (rain == null) missingRain = true;
      else {
        rainHigh = Math.max(rainHigh ?? rain, rain);
        rainLow = Math.min(rainLow ?? rain, rain);
      }
      if (row.uv == null || row.uv < 0) missingUV = true;
      else {
        uv = Math.max(uv ?? 0, row.uv);
        uvLow = Math.min(uvLow ?? row.uv, row.uv);
      }
    }
    const wall = clockWallAt(clock, new Date(row.time));
    if (Math.floor(+wall / DAY_MS) !== clock.day) continue;
    const minute = wall.getUTCHours() * 60 + wall.getUTCMinutes();
    if (row.visibility == null) missingVis = true;
    else {
      visHigh = Math.max(visHigh ?? row.visibility, row.visibility);
      visLow = Math.min(visLow ?? row.visibility, row.visibility);
    }
    if (row.temperature == null) missingTemp = true;
    else {
      if (!high || row.temperature > high.temperature) high = {temperature: row.temperature, minute};
      if (!low || row.temperature < low.temperature) low = {temperature: row.temperature, minute};
    }
  }
  return {
    high: missingTemp ? null : high, low: missingTemp ? null : low,
    uv: missingUV ? null : uv, uvLow: missingUV ? null : uvLow,
    visHigh: missingVis ? null : visHigh, visLow: missingVis ? null : visLow,
    rainHigh: missingRain ? null : rainHigh, rainLow: missingRain ? null : rainLow
  };
}

function forecastDay(rows, clock) {
  const hours = Array(24).fill(null);
  if (!rows) return hours;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (Math.abs(row.time - clock.noon) > 14 * HOUR_MS) continue;
    const wall = clockWallAt(clock, new Date(row.time));
    if (Math.floor(+wall / DAY_MS) !== clock.day) continue;
    const h = wall.getUTCHours();
    // During the repeated hour use the second occurrence only once it begins.
    if (hours[h] && row.time > clock.currentDate) continue;
    hours[h] = forecastHour(rows, i);
    hours[h].localMinute = wall.getUTCMinutes();
  }
  return hours;
}

class SkyFeed {
  constructor(name) {
    this.cacheKey = name && "overview-feed-v1-" + name;
  }

  // Keep recent places in memory and only the latest response on disk.
  // Each URL includes the rounded coordinates and requested variables.
  recent = new Map();

  restore(url, parse, interval, now) {
    if (!url) return;
    const cached = this.recent.get(url);
    this.recent.delete(url);
    if (cached && now < cached.expires) {
      Object.assign(this, cached);
      this.restored = true;
      return;
    }
    if (!this.cacheKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(this.cacheKey));
      if (saved?.url !== url || !Number.isFinite(saved.time) || saved.time > now) return;
      this.data = parse(saved.payload);
      this.retryAt = saved.time + interval;
      this.expires = saved.time + 3 * interval;
      this.restored = true;
    } catch { /* Corrupt or unavailable storage does not prevent a request. */ }
  }

  saved(now) {
    return this.usable(now) && (this.failed || this.restored);
  }

  usable(now) {
    return !!this.data && now < this.expires;
  }

  rowsAt(now, time) {
    const rows = this.data;
    return this.usable(now) && rows.length && time >= rows[0].time && time <= rows.at(-1).time ? rows : null;
  }

  update(url, parse, interval, now) {
    if (url !== this.url) {
      if (this.url && this.usable(now)) {
        this.recent.set(this.url, {data: this.data, expires: this.expires, retryAt: this.retryAt});
        if (this.recent.size > 8) this.recent.delete(this.recent.keys().next().value);
      }
      this.controller?.abort();
      this.controller = null;
      this.url = url;
      this.data = null;
      this.failed = false;
      this.retryAt = 0;
      this.expires = 0;
      this.restored = false;
      this.restore(url, parse, interval, now);
    }
    if (!url || this.controller || now < this.retryAt) return;
    return this.request(url, parse, interval, now);
  }

  async request(url, parse, interval, now) {
    const controller = (this.controller = new AbortController());
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer"
      });
      if (!response.ok) throw new Error(String(response.status));
      const payload = await response.json();
      const result = parse(payload);
      if (controller !== this.controller) return;
      this.data = result;
      this.failed = false;
      this.retryAt = now + interval;
      this.expires = now + interval * 3;
      this.restored = false;
      if (this.cacheKey) {
        try {
          // Zero aurora probabilities are implicit in the empty grid.
          const stored = payload.coordinates ? {
            "Forecast Time": payload["Forecast Time"],
            coordinates: payload.coordinates.filter(point => point[2] > 0)
          } : payload;
          localStorage.setItem(this.cacheKey, JSON.stringify({url, time: now, payload: stored}));
        } catch { /* Keep the successful response in memory if storage is full. */ }
      }
    } catch {
      if (controller !== this.controller) return;
      this.failed = true;
      this.retryAt = now + 10 * 60000;
    } finally {
      clearTimeout(timeout);
      if (controller === this.controller) this.controller = null;
    }
  }
}

class SkyForecast {
  weather = new SkyFeed("weather");
  marine = new SkyFeed("marine");
  aurora = new SkyFeed("aurora");

  update(lat, lon, now, refresh, paused = false) {
    const enabled = settings.forecast.value;
    const allow =
      enabled &&
      (settings.shareLocation.value ||
        (lat === globals.DEFAULT_LATITUDE &&
          lon === globals.DEFAULT_LONGITUDE &&
          !settings.geolocation.value));
    const query = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      hourly: [...WEATHER_FIELDS, ...CLOUD_FIELDS, "uv_index", "temperature_2m", "wind_gusts_10m", "visibility", "direct_normal_irradiance"].join(","),
      wind_speed_unit: "kn",
      timeformat: "unixtime",
      past_days: 2,
      forecast_days: 7
    });
    const url = allow ? "https://api.open-meteo.com/v1/forecast?" + query : null;

    const marineURL = allow && settings.waves?.value
      ? "https://marine-api.open-meteo.com/v1/marine?" + new URLSearchParams({
          latitude: query.get("latitude"), longitude: query.get("longitude"),
          hourly: "wave_height,sea_level_height_msl,sea_surface_temperature", cell_selection: "sea", timeformat: "unixtime",
          past_days: 2, forecast_days: 7
        })
      : null;
    const auroraURL =
      settings.weather.value && enabled
        ? "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json"
        : null;
    // In Settings and previews discard mismatched results without sending requests.
    if (paused) {
      if (marineURL !== this.marine.url) this.marine.update(null);
      if (url !== this.weather.url) this.weather.update(null);
      if (auroraURL !== this.aurora.url) this.aurora.update(null);
    } else {
      this.marine.update(marineURL, data => marineRows(data, lat, lon), HOUR_MS, now)?.then(refresh);
      this.weather.update(url, forecastRows, HOUR_MS, now)?.then(refresh);
      this.aurora
        .update(
          auroraURL,
          (payload) => {
            const time = Date.parse(payload["Forecast Time"]);
            if (!Number.isFinite(time)) throw new Error("Invalid forecast");
            const grid = new Uint8Array(360 * 181);
            for (const [x, y, value] of payload.coordinates) grid[x * 181 + y + 90] = value;
            return { time, grid };
          },
          30 * 60000,
          now
        )
        ?.then(refresh);
    }
    this.demo = enabled && !allow;
    this.city = allow && lat === AUCKLAND.lat && lon === AUCKLAND.lon;
    this.status = !enabled
      ? "Forecast off."
      : !allow
        ? "Enable custom location forecasts to get local weather."
        : this.weather.failed
          ? "Weather update failed. Retrying in 10 minutes."
          : !this.weather.data
            ? paused
              ? "Close settings to load weather."
              : "Loading forecast…"
            : "";
  }

  waves(clock, now, rows = this.marine.usable(now) ? this.marine.data : null) {
    if (!rows?.length) return null;
    // Cache the two occurrences of each notch around the selected time.
    // Use the same transition width as the continuous tide contour.
    const time = +clock.currentDate;
    const key = [Math.floor(time / HOUR_MS), clock.zone, clock.solarOffset].join("/");
    if (this.waveKey !== key || this.waveRows !== rows) {
      this.waveKey = key;
      this.waveRows = rows;
      this.wavePairs = Array.from({length: 24}, () => ({}));
      for (const row of rows) {
        const delta = row.time - time;
        if (delta < -WAVE_BLEND_HOURS * HOUR_MS || delta > 25 * HOUR_MS) continue;
        const h = clockWallAt(clock, new Date(row.time)).getUTCHours();
        if (delta <= 0) this.wavePairs[h].past = row;
        else this.wavePairs[h].future ??= row;
      }
    }
    return this.wavePairs.map(({past, future}) => {
      if (!past && !future) return null;
      const age = (time - (past?.time ?? future.time - DAY_MS)) / HOUR_MS;
      if (age <= 0) return past ?? null;
      if (age >= WAVE_BLEND_HOURS) return future ?? null;
      const f = skyEase(age / WAVE_BLEND_HOURS);
      if (past?.height == null || future?.height == null) {
        const height = past?.height ?? future?.height;
        if (height == null) return null;
        return {height, seaLevel: past?.height == null ? future.seaLevel : past.seaLevel, opacity: past?.height == null ? f : 1 - f};
      }
      const seaLevel = past.seaLevel == null || future.seaLevel == null ? null
        : past.seaLevel + (future.seaLevel - past.seaLevel) * f;
      return {height: past.height + (future.height - past.height) * f, seaLevel};
    });
  }

  // On a first visit without a usable feed, keep the preview local. These
  // example rows never enter the forecast cache or generate timeline events.
  sampleWeather(clock, lat, lon) {
    const key = [clock.day, clock.zone, clock.solarOffset, lat, lon].join("/");
    if (this.sample?.key === key) return this.sample.rows;

    const rows = Array.from({length: 58}, (_, i) => {
      const time = Math.floor(clock.noon / HOUR_MS + i - 16) * HOUR_MS;
      const h = clockWallAt(clock, new Date(time)).getUTCHours();
      const sample = AUCKLAND_SAMPLE[h];
      const daylight = SunCalc.getPosition(new Date(time - HOUR_MS / 2), lat, lon).altitude > 0;
      return {...sample, time, visibility: AUCKLAND_VISIBILITY[h], seaTemperature: AUCKLAND_SEA_TEMPERATURE[h],
        seaLevel: demoSeaLevel(time), uv: daylight ? sample.uv : 0, simulated: true};
    });
    this.sample = {key, rows};
    return rows;
  }

  // Repeat whole days only for the display. The timeline and live feed
  // retain the original timestamps and never receive simulated events.
  displayWeather(clock, now, lat, lon) {
    const rows = this.weather.data;
    if (rows ? !this.weather.usable(now) : this.city || this.demo || this.weather.failed)
      return this.sampleWeather(clock, lat, lon);
    const time = +clock.currentDate;
    if (!rows?.length || (time >= rows[0].time && time <= rows.at(-1).time)) return rows;
    const cycle = 24 * Math.floor(rows.length / 24);
    if (!cycle) return rows;
    const key = [clock.day, clock.zone, clock.solarOffset, lat, lon].join("/");
    if (this.simulation?.source === rows && this.simulation.key === key) return this.simulation.rows;

    // Cover the entire local day plus the rolling 24-hour cloud window.
    const first = Math.floor((clock.noon - rows[0].time) / HOUR_MS) - 16;
    const simulated = Array.from({length: 58}, (_, n) => {
      const index = first + n;
      if (rows[index]) return rows[index];
      const source = rows[((index % cycle) + cycle) % cycle];
      const time = rows[0].time + index * HOUR_MS;
      // Keep UV dark at night and scale the borrowed profile for the new season.
      const altitude = t => Math.max(0, Math.sin(SunCalc.getPosition(new Date(t - HOUR_MS / 2), lat, lon).altitude));
      const uv = source.uv == null ? null : source.uv *
        Math.min(2, altitude(time) / Math.max(.1, altitude(source.time))) ** 2;
      return {...source, time, uv, simulated: true};
    });
    this.simulation = {source: rows, key, rows: simulated};
    return simulated;
  }

  day(clock, now, rows = now < this.weather.expires ? this.weather.data : null) {
    const key = [clock.day, clock.zone, clock.solarOffset, clock.currentDate - clockWallAt(clock, clock.currentDate)].join(
      "/"
    );
    if (this.key !== key || this.rows !== rows) {
      this.key = key;
      this.rows = rows;
      this.hours = forecastDay(rows, clock);
      this.daily = dailyReadings(rows, clock);
    }
    return this.hours;
  }

  rainbows(clock, now, lat, lon) {
    const rows = now < this.weather.expires ? this.weather.data : null;
    if (!rows) return [];
    const key = [clock.zone, clock.solarOffset, lat, lon].join("/");
    if (this.rainbowKey !== key || this.rainbowRows !== rows) {
      this.rainbowKey = key;
      this.rainbowRows = rows;
      this.rainbowTimes = rainbowWindows(rows, lat, lon).map(({time}) => {
        const wall = clockWallAt(clock, new Date(time));
        return {time, minute: wall.getUTCHours() * 60 + wall.getUTCMinutes()};
      });
    }
    // Use elapsed time for the rolling dial, including the five-minute fade.
    const current = +clock.currentDate;
    return this.rainbowTimes.filter(({time}) => time > current - 5 * 60000 && time <= current + DAY_MS);
  }

  upcoming(clock, now, rows = now < this.weather.expires ? this.weather.data : null) {
    const time = +clock.currentDate;
    const key = [clock.day, Math.floor(clock.currentDayPercentage * 24), Math.floor(time / HOUR_MS), clock.zone, clock.solarOffset].join("/");
    if (this.windKey !== key || this.windRows !== rows) {
      this.windRows = rows;
      this.windKey = key;
      const windHours = upcomingWind(rows, time, clock);
      // Sample both ends of the local hour. The end is also the next
      // hour's start, including at midnight and repeated DST hours.
      const elapsed = Math.round(clock.currentDayPercentage * DAY_MS) % HOUR_MS;
      const start = time - elapsed;
      const cloudsAt = instant => {
        const hours = upcomingWind(rows, instant - 1, clock);
        return weatherLayers(hours.map(row => {
          if (!row) return null;
          const i = rows.indexOf(row);
          const hour = forecastHour(rows, i);
          return {...hour, shape: cloudShape(hour, rows[i - 1], rows[i + 1])};
        }));
      };
      // Keep the adjacent forecast hours for the sky tint and both partial
      // hours at the ends of the dial. Convert to local time once per hour.
      const intervals = [];
      for (let i = 0; i < (rows?.length || 0); i++) {
        const delta = rows[i].time - time;
        if (delta <= -2 * HOUR_MS || delta > DAY_MS) continue;
        const wall = clockWallAt(clock, new Date(rows[i].time));
        intervals.push({...forecastHour(rows, i), minute: wall.getUTCHours() * 60 + wall.getUTCMinutes()});
      }
      this.window = {windHours, intervals, start, cloudStart: cloudsAt(start), cloudLayers: cloudsAt(start + HOUR_MS)};
    }
    return {...this.window, cloudFraction: (time - this.window.start) / HOUR_MS};
  }

  auroraAt(clock, lat, lon) {
    const data = this.aurora.data;
    if (!data || Math.abs(clock.currentDate - data.time) > 90 * 60000) return false;
    return data.grid[((Math.round(lon) + 360) % 360) * 181 + Math.round(lat) + 90] >= 20;
  }
}

// Each notch shows the next occurrence of its local hour, including DST repeats.
function upcomingWind(rows, time, clock) {
  const wind = Array(24).fill(null);
  for (const row of rows || []) {
    if (row.time <= time || row.time > time + 25 * HOUR_MS) continue;
    const wall = typeof clock === "string" ? wallTime(new Date(row.time), clock) : clockWallAt(clock, new Date(row.time));
    // Some zones have a half-hour or quarter-hour UTC offset.
    if (row.time - wall.getUTCMinutes() * 60000 <= time) continue;
    const h = wall.getUTCHours();
    wind[h] ??= row;
  }
  return wind;
}

// Rain and direct normal irradiance cover the hour ending at row.time.
// These thresholds are display estimates, not observations of a rainbow.
function rainbowWindows(rows, lat, lon) {
  const peaks = [];
  let last;
  for (const [i, row] of rows.entries()) {
    if (!(hourlyRain(row) > 0) || row.code >= 95 || row.snow > 0) continue;
    const elevation = SunCalc.getPosition(new Date(row.time), lat, lon).altitude * 180 / Math.PI;
    if (elevation <= 0 || elevation >= 42) continue;
    const clears = [1, 2].some(hours => {
      const next = rows[i + hours];
      return next?.time === row.time + hours * HOUR_MS && hourlyRain(next) === 0 &&
        !(next.snow > 0) && !(next.code >= 95);
    });
    // Strong direct sunlight can reach a shower even under extensive cloud.
    // Accept weaker sunlight for a clearing, or use cloud cover if the feed lacks irradiance.
    const clearing = clears && row.cloud != null && row.cloud <= 65;
    if (row.directSun == null ? !clearing : row.directSun < (clearing ? 50 : 100)) continue;
    if (row.time - last !== HOUR_MS) peaks.push(row);
    else if (row.directSun > (peaks.at(-1).directSun ?? 0)) peaks[peaks.length - 1] = row;
    last = row.time;
  }
  return peaks;
}
