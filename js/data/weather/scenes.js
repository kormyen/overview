"use strict";

function sunlightAt(band, minute) {
  if (band.missing) return { day: band.full, distance: band.full ? 720 : -720, edge: 0 };
  const rise = band.rise * 1440,
    set = band.set * 1440;
  const day = (minute - rise + 1440) % 1440 < (set - rise + 1440) % 1440;
  const delta = (m) => Math.abs(((minute - m + 2160) % 1440) - 720);
  const edge = delta(rise) < delta(set) ? rise : set;
  return { day, distance: (day ? 1 : -1) * delta(edge), edge };
}

// Signed minutes to the nearest sunrise or sunset. Keep a short afterglow.
function cloudLight(distance, visibility) {
  const intensity = skyEase((distance + 42) / 42) * visibility;
  const rose = 1 - skyEase(Math.abs(distance) / (distance < 0 ? 42 : 180));
  return {intensity, rose};
}

function weatherKind(row) {
  if (!row) return "clear";
  if (row.code >= 95) return "storm";
  if (row.snow > 0 || [71, 73, 75, 77, 85, 86].includes(row.code)) return "snow";
  if (row.rain > 0) return "rain";
  if ([45, 48].includes(row.code)) return "fog";
  return row.cloud >= 25 ? "cloud" : "clear";
}

// These shapes illustrate the modelled cover. They are not cloud observations.
function cloudShape(row, previous, next) {
  if (row.code >= 95 || [65, 67, 82].includes(row.code) || row.rain >= 7.5) return "front";
  const cover = row.cloud;
  if (!(cover > 10)) return null;
  const {low = null, mid = null, high = null} = row;
  if (high >= cover * .65 && high > Math.max(low, mid) * 1.5) return "veil";
  if (cover >= 85) return "mist";
  if (cover >= 65) {
    const clearing = [previous, next].some(h => h?.cloud != null && h.cloud <= cover - 30);
    return clearing && !row.rain ? "silver" : "broken";
  }
  if (mid > low && mid >= cover * .5) return "broken";
  return cover < 35 ? "cells" : "gold";
}

// Show a faint forecast in advance. Reach full strength at the event and
// disappear within five displayed minutes, even while scrubbing backwards.
function rainbowOpacity(minutesSince) {
  if (minutesSince <= 0) return .32 + .68 * skyEase(1 + minutesSince / 60);
  return 1 - skyEase(minutesSince / 5);
}

// Clip the forecast to the next 24 elapsed hours at the displayed minute.
// Keep rows in time order, including repeated hours on a daylight saving change.
function dialWeather(intervals, time, shower) {
  const first = Math.floor(time / 60000) * 60000;
  const sectors = [];
  for (const row of intervals) {
    const skip = Math.max(0, (first - row.time) / 60000);
    const length = Math.min(60, (first + DAY_MS - row.time) / 60000) - skip;
    if (length <= 0) continue;
    const start = (row.minute + skip) % 1440;
    const end = start + length;
    const hour = row.time === shower?.time ? shower : row;
    sectors.push({...hour, start, end: Math.min(end, 1440)});
    if (end > 1440) sectors.push({...hour, start: 0, end: end - 1440});
  }
  return weatherLayers(sectors);
}

function weatherLayers(hours) {
  const layers = { clouds: [], rain: [], snow: [], fog: [], storms: [], rainbows: [] };
  for (let h = 0; h < hours.length; h++) {
    const row = hours[h];
    if (!row) continue;
    const start = row.start ?? h * 60,
      end = row.end ?? start + 60,
      kind = weatherKind(row);
    const shape = row.shape !== undefined ? row.shape : cloudShape(row, hours[h - 1], hours[h + 1]);
    if (shape) {
      const cover = Math.max(row.cloud || 0, shape === "front" ? 75 : 0);
      layers.clouds.push([start, end, cover / 100, kind === "storm", shape]);
    }
    if (row.rain > 0) layers.rain.push([start, end, row.rain]);
    if (kind === "snow") layers.snow.push([start, end, row.snow || 0.1]);
    if (kind === "fog") layers.fog.push([start, end]);
    if (kind === "storm") {
      const prev = layers.storms.at(-1);
      // The first and last sectors can touch on the dial a day apart.
      const adjacent = weatherKind(hours[h - 1]) === "storm";
      if (adjacent && prev[1] % 1440 === start) prev[1] += end - start;
      else layers.storms.push([start, end]);
    }
  }
  return layers;
}

// Illustrations are deliberately separate from the live forecast and local time.
const SKY_EXAMPLES = [
  "Clear",
  "Partly cloudy",
  "Fog",
  "Light rain · 0.5 mm/h",
  "Rain · 3 mm/h",
  "Heavy rain · 12 mm/h",
  "Thunderstorm",
  "Snow",
  "Rainbow",
  "Twilight",
  "Aurora",
  "Meteor shower",
  "Blood Moon",
  "Solar eclipse",
  "Clear night"
];
// Central Auckland, Open-Meteo weather and marine forecasts for 20 Dec 2026.
// Local hours 00–23. These values are for illustration only, never alerts.
const AUCKLAND = {lat: -36.85, lon: 174.76, zone: "Pacific/Auckland"};
// Illustrative hourly visibility in metres for the offline sample.
const AUCKLAND_VISIBILITY = [
  25400, 24800, 23200, 21800, 19300, 18500, 20100, 23900, 28800, 33400, 32100, 29100,
  21400, 18600, 20200, 16900, 14200, 17600, 12500, 16300, 19400, 21700, 25200, 26100
];
// Hourly sea surface temperatures in °C for the simulated Auckland day.
const AUCKLAND_SEA_TEMPERATURE = [
  21.7, 21.6, 21.6, 21.5, 21.4, 21.4, 21.3, 21.3, 21.3, 21.2, 21.3, 21.3,
  21.3, 21.3, 21.3, 21.3, 21.3, 21.3, 21.3, 21.3, 21.3, 21.2, 21.1, 21.0
];
const AUCKLAND_SAMPLE = [
  [237, 8.6, 20.2, 16.5, 0.0, 0, 0.0, 0.0, 0.0, 0, 0, 0, 0, 0.26, -0.03],
  [237, 8.8, 17.5, 16.7, 0.0, 0, 0.0, 0.0, 0.0, 12, 12, 0, 0, 0.26, 0.42],
  [237, 9.3, 20.6, 16.1, 0.0, 1, 0.0, 0.0, 0.0, 36, 36, 0, 0, 0.28, 0.76],
  [241, 8.3, 18.1, 16.5, 0.0, 1, 0.0, 0.0, 0.0, 34, 34, 0, 0, 0.3, 0.94],
  [243, 9.1, 19.2, 16.5, 0.0, 3, 0.0, 0.0, 0.0, 85, 85, 0, 0, 0.32, 0.92],
  [239, 9.6, 19.4, 16.7, 0.0, 3, 0.0, 0.0, 0.0, 91, 91, 2, 0, 0.3, 0.74],
  [239, 8.8, 19.4, 16.4, 0.0, 1, 0.0, 0.0, 0.0, 48, 47, 16, 0, 0.3, 0.44],
  [239, 8.4, 18.7, 17.0, 0.1, 1, 0.0, 0.0, 0.0, 41, 41, 10, 0, 0.28, 0.06],
  [239, 10.9, 24.5, 18.0, 0.55, 2, 0.0, 0.0, 0.0, 55, 45, 29, 0, 0.3, -0.32],
  [244, 9.7, 25.7, 19.1, 1.3, 0, 0.0, 0.0, 0.0, 10, 10, 0, 0, 0.34, -0.57],
  [246, 11.5, 27.6, 20.6, 3.1, 2, 0.0, 0.0, 0.0, 63, 52, 25, 0, 0.36, -0.62],
  [249, 12.3, 29.4, 21.2, 6.25, 3, 0.0, 0.0, 0.0, 80, 71, 41, 0, 0.38, -0.45],
  [252, 13.0, 31.1, 21.4, 6.9, 51, 0.1, 0.0, 0.0, 59, 45, 28, 0, 0.38, -0.08],
  [252, 12.5, 31.1, 20.9, 8.7, 51, 0.2, 0.0, 0.0, 63, 27, 56, 2, 0.4, 0.37],
  [250, 13.0, 31.1, 21.4, 8.4, 51, 0.1, 0.0, 0.0, 58, 20, 48, 0, 0.42, 0.77],
  [248, 13.5, 32.1, 21.5, 8.6, 51, 0.1, 0.1, 0.0, 57, 22, 54, 0, 0.44, 1.0],
  [246, 13.3, 32.1, 21.0, 6.5, 51, 0.2, 0.1, 0.0, 30, 20, 20, 2, 0.46, 1.03],
  [244, 13.1, 31.3, 20.7, 6.0, 51, 0.2, 0.0, 0.0, 31, 18, 21, 0, 0.46, 0.86],
  [250, 13.4, 30.9, 20.0, 4.1, 51, 0.3, 0.1, 0.0, 23, 19, 9, 4, 0.46, 0.55],
  [249, 13.1, 30.7, 19.0, 2.05, 51, 0.2, 0.0, 0.0, 61, 12, 8, 52, 0.46, 0.14],
  [241, 11.5, 29.4, 17.8, 0.8, 51, 0.1, 0.0, 0.0, 27, 11, 18, 0, 0.44, -0.29],
  [239, 10.3, 25.7, 16.8, 0.1, 51, 0.1, 0.0, 0.0, 38, 13, 17, 15, 0.4, -0.67],
  [242, 9.7, 22.4, 16.7, 0.0, 1, 0.0, 0.0, 0.0, 30, 6, 16, 13, 0.38, -0.86],
  [244, 10.1, 20.0, 16.4, 0.0, 2, 0.0, 0.0, 0.0, 57, 27, 1, 41, 0.38, -0.8],
].map(([from, speed, gust, temperature, uv, code, rain, showers, snow, cloud, low, mid, high, height, seaLevel]) =>
    ({from, speed, gust, temperature, uv, code, rain, showers, snow, cloud, low, mid, high, height, seaLevel}));

// Auckland Airport NZAA, 3, 18, 22 and 24 January 2026 NZDT. IEM METAR archive.
// prettier-ignore
const EXAMPLE_WINDS=[
  [[120,7],[80,6],[60,5],[40,3],[30,2],[350,3],[320,4],[30,2],[360,1],[270,2],[290,3],[200,4],[210,5],[210,5],[220,7],[240,12],[210,13],[200,13],[210,10],[180,6],[170,6],[170,7],[130,8],[100,10]],
  [[70,9],[80,6],[110,9],[120,13],[120,13],[120,11],[90,9],[150,6],[130,8],[120,15],[120,18],[100,14],[100,13],[120,14],[110,16],[100,14],[120,14],[100,12],[110,12],[110,16],[100,10],[90,8],[100,8],[110,10]],
  [[30,9],[30,9],[50,7],[310,4],[200,6],[230,8],[270,14],[260,20],[260,22],[260,20],[260,17],[260,12],[250,20],[270,19],[270,18],[260,20],[260,21],[260,23],[250,21],[260,19],[260,17],[260,17],[260,19],[260,17]],
  [[290,9],[260,17],[250,17],[260,25],[280,18],[270,16],[280,19],[270,22],[270,25],[270,26],[280,23],[280,20],[270,27],[260,30],[270,27],[260,28],[260,32],[260,25],[260,24],[260,24],[260,23],[250,17],[260,20],[270,19]]
];

function exampleScene(index) {
  const day = [3, 1, 0, 2, 2, 2, 3, 0, 1, 3, 0, 0, 0, 2, 2][index];
  const t = [683, 831, 420, 925, 925, 925, 1090, 495, 985, 1264, 1395, 92, 1338, 753, 1382][index];
  const [rise, set] = [
    [367, 1245],
    [381, 1243],
    [386, 1241],
    [388, 1240]
  ][day];
  const band = { rise: rise / 1440, set: set / 1440 };
  const hours = EXAMPLE_WINDS[day].map(([from, speed]) => ({ from, speed }));
  const layers = weatherLayers(hours);
  const kind = [
    "clear",
    "cloud",
    "fog",
    "rain",
    "rain",
    "rain",
    "storm",
    "snow",
    "rainbow",
    "clear",
    "aurora",
    "meteors",
    "blood",
    "eclipse",
    "clear"
  ][index];
  if (kind === "cloud")
    layers.clouds = [
      [341, 679, 0.85],
      [735, 1061, 0.8],
      [1057, 1173, 0.42]
    ];
  if (kind === "fog") layers.fog = [[240, 600]];
  if (kind === "snow")
    layers.snow = [
      [343, 689, 1],
      [772, 1066, 0.8]
    ];
  if (kind === "rainbow") layers.rainbows = [985];
  if (["rain", "storm", "rainbow"].includes(kind)) {
    const start = kind === "storm" ? 960 : 840,
      end = kind === "storm" ? 1170 : kind === "rainbow" ? 970 : 1020;
    layers.clouds = [[start - 34, end + 34, 0.95, kind === "storm"]];
    if (kind === "storm") layers.storms = [[start, end]];
    for (let lo = start; lo < end; lo += 60) {
      const n = (lo - start) / 60;
      layers.rain.push([
        lo,
        Math.min(end, lo + 60),
        kind === "storm" ? [4, 12, 8, 2][n] : kind === "rainbow" ? [3, 1, 0.5][n] : [0.5, 3, 12][index - 3]
      ]);
    }
  }
  return {
    waves: [1.2,1.1,.9,.6,.45,.38,.4,.55,.8,1.4,1.6,1.8,2,1.8,1.3,1.4,1.3,1.1,1.4,2.1,2.65,2.2,1.6,1.3]
      .map(height => ({height})),
    lat: AUCKLAND.lat,
    lon: AUCKLAND.lon,
    t,
    band,
    hours,
    layers,
    kind,
    moonPhase: kind === "blood" ? 0.5 : kind === "meteors" ? .89 : [0.49, 0.91, 0.11, 0.18][day],
    example: true
  };
}

// Ease both ends of a transition so the brightness has no sudden change in slope.
function skyEase(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

const SKY_TINT = {
  clear: [0, 0, 0, 0],
  cloud: [46, 65, 95, 0.28],
  fog: [109, 130, 152, 0.56],
  rain: [20, 51, 82, 0.52],
  // A cool rain tint under the local violet storm gradient.
  storm: [16, 34, 68, 0.55, 1],
  snow: [87, 116, 148, 0.57],
  rainbow: [16, 54, 93, 0.35],
  eclipse: [0, 0, 0, 0]
};

function weatherTint(scene) {
  if (scene.example) return SKY_TINT[scene.kind] || SKY_TINT.clear;
  if (!settings.weather.value) return SKY_TINT.clear;
  // Blend the colours at adjacent hour centres, without moving the forecast marks.
  const position = scene.t / 60 - 0.5;
  const left = Math.floor(position);
  const f = skyEase(position - left);
  const earlier = left < 0 ? scene.previousHour : scene.hours[left];
  const later = left === 23 ? scene.nextHour : scene.hours[left + 1];
  const before = SKY_TINT[weatherKind(earlier || later)];
  const after = SKY_TINT[weatherKind(later || earlier)];
  const a = (1 - f) * before[3],
    b = f * after[3];
  if (!a && !b) return SKY_TINT.clear;
  const channel = (i) => (a * before[i] + b * after[i]) / (a + b);
  const storm = (1 - f) * (before[4] || 0) + f * (after[4] || 0);
  return [channel(0), channel(1), channel(2), a + b, storm];
}
