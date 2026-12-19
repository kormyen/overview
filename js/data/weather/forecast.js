"use strict";

const HOUR_MS = 3600000;
const WEATHER_FIELDS = [
  "wind_speed_10m",
  "wind_direction_10m",
  "weather_code",
  "rain",
  "showers",
  "snowfall",
  "cloud_cover"
];

// Index by instant. Convert to the selected wall clock only when building a dial.
function forecastRows({ hourly }) {
  if (!hourly?.time?.length || WEATHER_FIELDS.some((k) => hourly[k]?.length !== hourly.time.length))
    throw new Error("Incomplete forecast");
  return hourly.time.map((seconds, i) => {
    if (!Number.isFinite(seconds) || (i && seconds - hourly.time[i - 1] !== 3600))
      throw new Error("Invalid forecast time");
    const at = (key) => (Number.isFinite(hourly[key][i]) ? hourly[key][i] : null);
    return {
      time: seconds * 1000,
      speed: at("wind_speed_10m"),
      from: at("wind_direction_10m"),
      code: at("weather_code"),
      cloud: at("cloud_cover"),
      rain: at("rain"),
      showers: at("showers"),
      snow: at("snowfall")
    };
  });
}

function forecastDay(rows, clock) {
  const hours = Array(24).fill(null);
  if (!rows) return hours;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (Math.abs(row.time - clock.noon) > 14 * HOUR_MS) continue;
    const wall = wallTime(new Date(row.time), clock.zone);
    if (Math.floor(+wall / DAY_MS) !== clock.day) continue;
    const h = wall.getUTCHours();
    // During the repeated hour use the second occurrence only once it begins.
    if (hours[h] && row.time > clock.currentDate) continue;
    // Precipitation totals cover the hour ending at the reported timestamp.
    const end = rows[i + 1];
    hours[h] = {
      ...row,
      rain: end?.rain == null && end?.showers == null ? null : (end.rain || 0) + (end.showers || 0),
      snow: end?.snow ?? null
    };
  }
  return hours;
}

class SkyFeed {
  update(url, parse, interval, now) {
    if (url !== this.url) {
      this.controller?.abort();
      this.controller = null;
      this.url = url;
      this.data = null;
      this.failed = false;
      this.retryAt = 0;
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
      const result = parse(await response.json());
      if (controller !== this.controller) return;
      this.data = result;
      this.failed = false;
      this.retryAt = now + interval;
      this.expires = now + interval * 3;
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
  weather = new SkyFeed();
  aurora = new SkyFeed();

  update(lat, lon, now, refresh, paused = false) {
    const enabled = settings.sky.value && settings.forecast.value;
    const allow =
      enabled &&
      (settings.shareLocation.value ||
        (lat === globals.DEFAULT_LATITUDE &&
          lon === globals.DEFAULT_LONGITUDE &&
          !settings.geolocation.value));
    const query = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      hourly: WEATHER_FIELDS.join(","),
      wind_speed_unit: "kn",
      timeformat: "unixtime",
      past_days: 2,
      forecast_days: 7
    });
    const url = allow ? "https://api.open-meteo.com/v1/forecast?" + query : null;

    const auroraURL =
      settings.events.value && enabled
        ? "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json"
        : null;
    // In Settings and previews discard mismatched results without sending requests.
    if (paused) {
      if (url !== this.weather.url) this.weather.update(null);
      if (auroraURL !== this.aurora.url) this.aurora.update(null);
    } else {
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

  day(clock, now) {
    const rows = now < this.weather.expires ? this.weather.data : null;
    const key = [clock.day, clock.zone, clock.currentDate - wallTime(clock.currentDate, clock.zone)].join(
      "/"
    );
    if (this.key !== key || this.rows !== rows) {
      this.key = key;
      this.rows = rows;
      this.hours = forecastDay(rows, clock);
    }
    return this.hours;
  }

  wind(clock, now) {
    const rows = now < this.weather.expires ? this.weather.data : null;
    const time = +clock.currentDate;
    const key = [clock.day, Math.floor(clock.currentDayPercentage * 24), Math.floor(time / HOUR_MS), clock.zone].join("/");
    if (this.windKey !== key || this.windRows !== rows) {
      this.windRows = rows;
      this.windKey = key;
      this.windHours = upcomingWind(rows, time, clock.zone);
    }
    return this.windHours;
  }

  auroraAt(clock, lat, lon) {
    const data = this.aurora.data;
    if (!data || Math.abs(clock.currentDate - data.time) > 90 * 60000) return false;
    return data.grid[((Math.round(lon) + 360) % 360) * 181 + Math.round(lat) + 90] >= 20;
  }
}

// Each notch shows the next occurrence of its local hour, including DST repeats.
function upcomingWind(rows, time, zone) {
  const wind = Array(24).fill(null);
  for (const row of rows || []) {
    if (row.time <= time || row.time > time + 25 * HOUR_MS) continue;
    const wall = wallTime(new Date(row.time), zone);
    // Some zones have a half-hour or quarter-hour UTC offset.
    if (row.time - wall.getUTCMinutes() * 60000 <= time) continue;
    const h = wall.getUTCHours();
    wind[h] ??= row;
  }
  return wind;
}
