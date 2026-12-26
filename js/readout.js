"use strict";

const pad = n => String(n).padStart(2, "0");
const hm = wall => pad(wall.getUTCHours()) + ":" + pad(wall.getUTCMinutes());
const setText = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};

// The selected reading must never include tomorrow's values from the blended dial.
function selectedMarineAt(scene, time, field) {
  return scene.marineRows?.length
    ? marineAt(scene.marineRows, time, field)
    : scene.waves && waveHeightAt(scene.waves, scene.t / 60, field);
}

// Apply the local reference only to displayed heights. The ring uses relative levels.
function chartDatumOffset({lat, lon}, custom = "") {
  if (custom.trim() && Number.isFinite(Number(custom))) return Number(custom);
  return lat === AUCKLAND.lat && lon === AUCKLAND.lon ? 1.94 : null;
}

function tideReading(scene, series, time, offset = null) {
  const raw = series ? series.height(time) : selectedMarineAt(scene, time, "seaLevel");
  if (!Number.isFinite(raw)) return "";
  const level = raw + (offset ?? 0);
  return (series?.estimated(time) ? "≈" : "") + (Math.abs(level) < .05 ? "0.0" : level.toFixed(1));
}

function ClockReadout(reduced) {
  const weather = document.getElementById("weatherInfo");
  const info = document.getElementById("tideInfo");
  const clockTime = document.getElementById("clockTime");
  const clockDate = document.getElementById("clockDate");
  const rollTime = rollingReadout(clockTime, reduced);
  const rollDate = rollingReadout(clockDate, reduced);
  const windSpeed = document.getElementById("windSpeed");
  const windGust = document.getElementById("windGust");
  const windFrom = document.getElementById("windFrom");
  const temperature = document.getElementById("temperature");
  const tempHigh = document.getElementById("tempHigh");
  const tempLow = document.getElementById("tempLow");
  const seaUnit = document.getElementById("seaUnit");
  const seaLevel = document.getElementById("seaLevel");
  const uvHigh = document.getElementById("uvHigh");
  const uvLow = document.getElementById("uvLow");
  const uvIndex = document.getElementById("uvIndex");
  const seaTemperature = document.getElementById("seaTemperature");
  const waveHeight = document.getElementById("waveHeight");
  const visibility = document.getElementById("visibility");
  const rainRate = document.getElementById("rainRate");
  const visHigh = document.getElementById("visHigh");
  const visLow = document.getElementById("visLow");
  const rainHigh = document.getElementById("rainHigh");
  const rainLow = document.getElementById("rainLow");
  const skyInfo = document.getElementById("skyInfo");
  const conditions = document.getElementById("conditions");
  const readings = new Map([
    windSpeed, windGust, temperature, tempHigh, tempLow, seaLevel, waveHeight, seaTemperature, uvHigh, uvLow, uvIndex,
    rainRate, rainHigh, rainLow, visibility, visHigh, visLow
  ].map(element => [element, rollingReadout(element, reduced)]));
  const directions = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");

  this.update = (clock, series, scene, location) => {
    info.hidden = !series;
    const wall = clockWall(clock);
    const time = hm(wall);
    if (clockTime.dateTime !== time) clockTime.dateTime = time;
    rollTime(time.replace(":", ""), clock.travelRate || 0, time);
    const date = [wall.getUTCFullYear(), pad(wall.getUTCMonth()+1), pad(wall.getUTCDate())].join(" ");
    rollDate(date, clock.travelRate || 0);
    const row = scene?.readingHour ?? scene?.hours[Math.floor(scene.t / 60)];
    const mapMode = readViewMode() === "map";
    const uv = settings.uv.value, waves = settings.waves.value;
    weather.hidden = !scene || !settings.forecast.value;
    windSpeed.parentElement.parentElement.hidden = !settings.wind.value;
    uvIndex.parentElement.parentElement.hidden = !uv;
    rainRate.parentElement.parentElement.hidden = !settings.weather.value;
    seaLevel.parentElement.parentElement.hidden = !waves;
    const height = waves && scene ? selectedMarineAt(scene, +clock.currentDate, "height") : null;
    const offset = chartDatumOffset(location, settings.chartDatum.value);
    const level = waves && settings.tide.value && scene ? tideReading(scene, series, +clock.currentDate, offset) : "";
    const reading = (element, text) => readings.get(element)(text, clock.travelRate || 0);
    const water = waves && scene ? selectedMarineAt(scene, +clock.currentDate, "seaTemperature") : null;
    const wave = height == null ? "" : height.toFixed(1) + "∼";
    const showLevel = !!level || (mapMode && settings.tide.value);
    reading(seaLevel, (showLevel ? level : wave) || "—");
    reading(waveHeight, showLevel ? wave : "");
    reading(seaTemperature, water == null ? "" : water.toFixed(1) + "°");
    setText(seaUnit, !level ? "m" : offset == null ? "m MSL" : "m CD");
    const datum = !showLevel ? "Wave height (m)" : offset == null ? "Level relative to mean sea level (m)" :
      "Estimated height above chart datum (m). Do not use for navigation.";
    if (seaLevel.title !== datum) seaLevel.title = datum;
    reading(windSpeed, row?.speed == null ? "—" : row.speed.toFixed(0));
    setText(windFrom, row?.from == null || !row.speed ? "" : directions[Math.round(row.from / 22.5) % 16]);
    reading(windGust, row?.gust == null ? "" : String(Math.round(row.gust)));
    const range = scene?.daily;
    reading(temperature, scene?.temperature == null ? "—" : String(Math.round(scene.temperature)));
    reading(tempHigh, range?.high ? String(Math.round(range.high.temperature)) : "");
    reading(tempLow, range?.low ? String(Math.round(range.low.temperature)) : "");
    reading(uvHigh, scene?.daily?.uv == null ? "" : String(Math.round(scene.daily.uv)));
    reading(uvLow, scene?.daily?.uvLow == null ? "" : String(Math.round(scene.daily.uvLow)));
    reading(uvIndex, scene?.uv == null ? "—" : String(Math.round(scene.uv)));
    const metres = scene?.visibility;
    reading(visibility, metres == null ? "—" : (metres / 1000).toFixed(1));
    reading(rainRate, row?.rain == null ? "—" : row.rain.toFixed(1));
    const daily = scene?.daily;
    reading(visHigh, daily?.visHigh == null ? "" : (daily.visHigh / 1000).toFixed(1));
    reading(visLow, daily?.visLow == null ? "" : (daily.visLow / 1000).toFixed(1));
    reading(rainHigh, daily?.rainHigh == null ? "" : daily.rainHigh.toFixed(1));
    reading(rainLow, daily?.rainLow == null ? "" : daily.rainLow.toFixed(1));
    setText(skyInfo, !mapMode && !weather.hidden && !row && (!waves || height == null) ? "No hourly weather data" : "");
    conditions.hidden = weather.hidden && !skyInfo.textContent && !series;
    if (!series) return;
    const t = +clock.currentDate;
    const label = series.estimated(t) ? "Estimated tide" : "Tide forecast";
    const lines = [label + " " + (series.height(t) + (offset ?? 0)).toFixed(2) + (offset == null ? " m MSL" : " m CD")];
    const seen = new Set();
    for (let i = series.next(t); seen.size < 2; i++) {
      const event = series.event(i);
      if (seen.has(event.type)) continue;
      seen.add(event.type);
      const tideWall = clockWallAt(clock, new Date(event.time));
      lines.push((event.estimated ? "≈ " : "") + (event.type === "high" ? "High " : "Low ") + ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][tideWall.getUTCDay()] + " " + hm(tideWall));
    }
    setText(info, lines[0] + "\n" + lines.slice(1).join("  \u00b7  "));
  };
}
