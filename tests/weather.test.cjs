const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function loadWeatherScripts(ctx) {
  for (const file of ["draw/weather", "draw/rainbow", "draw/night", "draw/clouds"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx, {filename: file});
  }
}

function loadSkyScripts(ctx) {
  for (const file of ["draw/blur", "draw/sea", "draw/wind", "draw/graduations", "draw/arcs", "draw/sky"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx, {filename: file});
  }
}

function load() {
  const ctx = vm.createContext({
    Date,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    SunCalc: require("../js/lib/suncalc.js"),
    Astronomy: require("../js/lib/astronomy.browser.min.js")
  });
  for (const file of ["time/timegregorian", "sun/suncalcwrapper", "weather/forecast", "weather/scenes", "weather/events"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data", file + ".js"), "utf8"), ctx);
  }
  vm.runInContext("Object.assign(this,{SkyFeed,SkyForecast,SkyEvents,SKY_EXAMPLES})", ctx);
  return ctx;
}

function clockAt(ctx, iso, zone = "UTC") {
  const clock = new ctx.TimeGregorian(new Date(iso));
  clock.offset = 0;
  clock.update(zone, Date.parse(iso));
  return clock;
}

test("only daytime Map sunlight expands beyond the original horizon glow", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  for (const distance of [-100, 0, 40, 70, 100, 360])
    assert.equal(ctx.sunGlowScale(false, distance), 1);
  for (const distance of [-100, 0, 40])
    assert.equal(ctx.sunGlowScale(true, distance), 1);
  assert.equal(ctx.sunGlowScale(true, 70), 1.6);
  assert.equal(ctx.sunGlowScale(true, 100), 2.2);
  assert.equal(ctx.sunGlowScale(true, 360), 2.2);
});

test("hourly rain includes showers and uses the end of the interval across midnight", () => {
  const ctx = load();
  const start = Date.parse("2026-01-03T10:00Z") / 1000;
  const hourly = {
    time: [start, start + 3600],
    wind_speed_10m: [10, 20],
    wind_direction_10m: [5, 10],
    weather_code: [61, 0],
    cloud_cover: [52, 25],
    rain: [0, 2],
    showers: [0, 1],
    snowfall: [0, 0]
  };
  const hours = ctx.forecastDay(
    ctx.forecastRows({ hourly }),
    clockAt(ctx, "2026-01-03T10:10Z", "Pacific/Auckland")
  );
  assert.equal(hours[23].rain, 3);
  assert.equal(hours[23].speed, 10);
  assert.equal(hours[0], null);
  hourly.time[1]++;
  assert.throws(() => ctx.forecastRows({ hourly }), /Invalid forecast/);
});

test("visibility is instantaneous and missing samples do not become zero", () => {
  const ctx = load();
  const hourly = {time: [0, 3600], visibility: [280, 25220]};
  for (const key of ["wind_speed_10m", "wind_direction_10m", "weather_code", "cloud_cover", "rain", "showers", "snowfall"])
    hourly[key] = [0, 0];
  const at = ms => ctx.instantAt(ctx.forecastRows({hourly}), ms, "visibility");
  assert.equal(at(0), 280);
  assert.equal(at(1800000), 12750);
  hourly.visibility = [0, null];
  assert.equal(at(0), 0);
  assert.equal(at(1800000), null);
  delete hourly.visibility;
  assert.equal(at(0), null);
});

test("daylight saving skips a missing hour and selects the correct repeated hour", () => {
  const ctx = load();
  const hours = (iso, start) =>
    ctx.forecastDay(
      [0, 1].map((i) => ({ time: Date.parse(start) + i * 3600000, speed: i + 1 })),
      clockAt(ctx, iso, "America/New_York")
    );
  assert.equal(hours("2026-03-08T06:00Z", "2026-03-08T06:00Z")[2], null);
  assert.equal(hours("2026-11-01T05:59Z", "2026-11-01T05:00Z")[1].speed, 1);
  assert.equal(hours("2026-11-01T06:00Z", "2026-11-01T05:00Z")[1].speed, 2);
});

test("one bolt pair per storm, no inferred rainbows after multiple clearings", () => {
  const ctx = load(),
    rows = [];
  rows[8] = rows[9] = { code: 95, rain: 3, cloud: 95 };
  rows[10] = rows[14] = { rain: 0, cloud: 20 };
  rows[13] = { rain: 1 };
  const layers = ctx.weatherLayers(rows);
  assert.deepEqual(Array.from(layers.storms.flat()), [480, 600]);
  assert.deepEqual(Array.from(layers.rainbows), []);
  assert.equal(layers.rain.length, 3);
});

test("sunlight handles midnight crossings and polar days", () => {
  const { sunlightAt } = load();
  assert.equal(sunlightAt({ rise: 0.75, set: 0.25 }, 0).day, true);
  assert.equal(sunlightAt({ rise: 0.75, set: 0.25 }, 360).day, false);
  for (const full of [true, false]) assert.equal(sunlightAt({ missing: true, full }, 720).day, full);
});

test("sample scenes have a complete wind dial and distinct names", () => {
  const ctx = load();
  assert.equal(new Set(ctx.SKY_EXAMPLES).size, 15);
  ctx.SKY_EXAMPLES.forEach((name, i) => {
    const scene = ctx.exampleScene(i);
    assert.equal(scene.hours.length, 24);
    assert.equal(scene.example, true);
  });
});

test("a late request cannot replace data for a new location", async () => {
  const ctx = load(),
    feed = new ctx.SkyFeed();
  const requests = {};
  ctx.fetch = (url) =>
    new Promise((resolve) => (requests[url] = () => resolve({ ok: true, json: async () => url })));
  const old = feed.update("old", (v) => v, 100, 1);
  const next = feed.update("new", (v) => v, 100, 2);
  requests.new();
  await next;
  requests.old();
  await old;
  assert.equal(feed.data, "new");
  assert.equal(
    feed.update("new", (v) => v, 100, 3),
    undefined
  );
  feed.update(null);
  assert.equal(feed.data, null);
});

test("custom coordinates require permission and are rounded before transmission", () => {
  const ctx = load(),
    forecast = new ctx.SkyForecast();
  ctx.settings = {
    forecast: { value: true },
    weather: { value: false },
    shareLocation: { value: false }
  };
  ctx.globals = { DEFAULT_LATITUDE: -36.85, DEFAULT_LONGITUDE: 174.76 };
  const calls = [];
  forecast.weather.update = (url) => {
    if (url) calls.push(new URL(url));
  };
  forecast.update(-36.8888, 174.1234, 0);
  assert.equal(calls.length, 0);
  ctx.settings.shareLocation.value = true;
  forecast.update(-36.8888, 174.1234, 0);
  assert.equal(calls[0].searchParams.get("latitude"), "-36.89");
  assert.equal(calls[0].searchParams.get("longitude"), "174.12");
});

test("eclipses depend on local visibility and contact time", () => {
  const ctx = load(),
    events = new ctx.SkyEvents();
  const check = (iso, lat, lon, day) => {
    const clock = clockAt(ctx, iso);
    return events.eclipse(clock, lat, lon, ctx.SunCalc.getMoonIllumination(clock.currentDate).phase, day);
  };
  assert.equal(check("2024-04-08T18:42Z", 32.8, -96.8, true), "eclipse");
  assert.equal(check("2024-04-08T22:00Z", 32.8, -96.8, true), null);
  assert.equal(check("2024-04-08T18:42Z", -36.85, 174.76, true), null);
  assert.equal(check("2022-11-08T11:00Z", -36.85, 174.76, false), "blood");
});

test("opening Settings preserves errors and sends no requests", () => {
  const ctx = load(),
    forecast = new ctx.SkyForecast();
  ctx.settings = {
    forecast: { value: true },
    weather: { value: false },
    shareLocation: { value: true }
  };
  let calls = 0;
  ctx.fetch = async () => {
    calls++;
    return { ok: false, status: 503 };
  };
  return new Promise((resolve) => forecast.update(20, 30, 0, resolve)).then(() => {
    forecast.update(20, 30, 1000, () => {}, true);
    assert.match(forecast.status, /failed/);
    forecast.update(40, 30, 1000, () => {}, true);
    assert.equal(forecast.weather.url, null);
    assert.equal(calls, 1);
  });
});

test("sky tint fades across an hourly weather change without a step", () => {
  const ctx = load();
  ctx.settings = { weather: { value: true } };
  const hours = [];
  hours[9] = { rain: 0, cloud: 0 };
  hours[10] = { rain: 5, cloud: 100 };
  const tint = (t) => ctx.weatherTint({ hours, t })[3];
  assert.equal(tint(570), 0);
  assert.equal(tint(600), 0.26);
  assert.equal(tint(630), 0.52);
  assert.ok(Math.abs(tint(599.99) - tint(600.01)) < 0.001);
  assert.deepEqual(Array.from(ctx.exampleScene(8).layers.rainbows), [985]);
});

test("clouds join across adjacent hours, including midnight", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const { cover } = ctx.cloudCoverage({
    clouds: [
      [1380, 1440, 1],
      [0, 60, 1]
    ],
    snow: []
  });
  assert.ok(cover[0] > 0.99);
  assert.equal(cover[720], 0);
  assert.ok(cover[60] > 0.45 && cover[60] < 0.55);
  assert.ok(cover.every((v, i) => Math.abs(v - cover[(i + 1) % 1440]) < 0.02));
});

test("weather and tint fade in and out together and honour reduced motion", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const fade = vm.runInContext("new WeatherFade()", ctx);
  const fog = [109, 130, 152, 0.56],
    clear = [0, 0, 0, 0];
  const image = {};
  const show = (time, reduced = false) => fade.update("fog", () => image, fog, time, reduced);
  const hide = (time) => fade.update(null, () => null, clear, time, false);
  show(0);
  assert.equal(fade.progress, 0);
  show(750);
  assert.equal(fade.progress, 0.5);
  assert.equal(fade.tint[3], 0.28);
  show(1500);
  hide(1600);
  assert.equal(fade.previous, image);
  hide(2350);
  assert.equal(fade.tint[3], 0.28);
  hide(3100);
  assert.equal(fade.previous, null);
  assert.equal(fade.tint[3], 0);
  show(3200, true);
  assert.equal(fade.progress, 1);
  assert.equal(fade.tint[3], 0.56);
});

test("wind advances one notch at a time and retains the others across midnight", () => {
  const ctx = load(), hour = 3600000;
  const start = Date.UTC(2026, 11, 20, 10); // 23:00 Auckland
  const rows = Array.from({length: 27}, (_, i) => ({time: start + i * hour, speed: i}));
  const before = ctx.upcomingWind(rows, start - 1, "Pacific/Auckland");
  const after = ctx.upcomingWind(rows, start + 1, "Pacific/Auckland");
  const midnight = ctx.upcomingWind(rows, start + hour, "Pacific/Auckland");
  assert.equal(before[23].speed, 0);
  assert.equal(after[23].speed, 24);
  assert.equal(midnight[0].speed, 25);
  for (let i = 1; i < 23; i++) assert.equal(before[i], midnight[i]);
  assert.equal(ctx.upcomingWind(rows.slice(0, 24), start + 1, "Pacific/Auckland")[23], null);
});

test("wind tracks changing targets every frame during travel and finishes quickly after stopping", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const ribbons = vm.runInContext("new WindRibbons()", ctx);
  const update = (from, ms, fast) => ribbons.update([{from, speed: 12}], ms, false, fast)[0].from;
  update(350, 0, false);
  const a = update(10, 30, true);
  const b = update(20, 60, true);
  assert.ok(a > 350 && a < 360);
  assert.ok(b > a || b < 20);
  assert.equal(update(20, 120, false), 20);
  assert.equal(ribbons.active, false);
  assert.equal(update(120, 140, false), 20);
  assert.ok(update(120, 160, true) > 20);
  assert.equal(update(120, 230, false), 120);
});

test("wind turns through north, changes strength, and respects reduced motion", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const ribbons = vm.runInContext("new WindRibbons()", ctx);
  const a = [{from: 350, speed: 10}], b = [{from: 10, speed: 20}];
  ribbons.update(a, 0);
  ribbons.update(b, 50);
  const mid = ribbons.update(b, 260)[0];
  assert.equal(mid.from, 0);
  assert.equal(mid.speed, 15);
  assert.equal(ribbons.update(b, 470)[0].from, 10);
  assert.equal(ribbons.active, false);
  assert.equal(ribbons.update(a, 500, true)[0].from, 350);
});

test("Auckland timeline targets match the clock's eclipse and shower effects", () => {
  const ctx = load();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/weather/timeline.js"), "utf8"), ctx);
  const events = new ctx.SkyEvents(), lat = -36.85, lon = 174.76;
  const list = ctx.skyTimeline(Date.UTC(2026, 11, 20), lat, lon);
  assert(list.some(e => e.label === "Solar eclipse"));
  assert(list.some(e => e.label === "Blood moon"));
  const meteors = list.filter(e => e.label === "Meteor Shower");
  assert.equal(meteors.length, 20);
  assert(list.some(e => e.time >= Date.UTC(2046, 0)));
  assert(list.every(e => e.time < Date.UTC(2046, 11, 20)));
  assert(meteors.every(e => new Date(e.time).getUTCMonth() === 11));
  for (const {time, label} of list) {
    const clock = clockAt(ctx, new Date(time).toISOString(), "Pacific/Auckland");
    const date = clock.currentDate;
    const day = ctx.SunCalc.getPosition(date, lat, lon).altitude > 0;
    if (label === "Meteor Shower") {
      assert(!day && ctx.meteorWindow(date, lat, lon));
    } else {
      const phase = ctx.SunCalc.getMoonIllumination(date).phase;
      assert.equal(events.eclipse(clock, lat, lon, phase, day), day ? "eclipse" : "blood");
    }
  }
});

test("timeline merges storm hours and excludes expired forecasts", () => {
  const ctx = load(), hour = 3600000;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/weather/timeline.js"), "utf8"), ctx);
  const forecast = new ctx.SkyForecast();
  forecast.weather.data = [95, 99, 1, 95].map((code, i) => ({code, time: i * hour}));
  forecast.weather.expires = hour;
  const rows = ctx.forecastTimeline(forecast, 0, 0, 0, 0);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].time, 3 * hour);
  assert.equal(ctx.forecastTimeline(forecast, 0, 0, 0, hour).length, 0);
});

test("solar shadow follows local contact times in either direction", () => {
  const ctx = load();
  for (const [lat, lon, year] of [[-36.85,174.76,2028],[32.8,-96.8,2024],[35.08,-106.65,2023]]) {
    const e = ctx.Astronomy.SearchLocalSolarEclipse(new Date(Date.UTC(year,0)), new ctx.Astronomy.Observer(lat,lon,0));
    const at = contact => ctx.eclipseShadow(e, true, +contact.time.date);
    assert.equal(at(e.partial_begin).amount, 0);
    assert.equal(at(e.partial_end).amount, 0);
    assert.equal(at(e.peak).amount, e.obscuration);
    assert(at(e.partial_begin).x < 0 && at(e.partial_end).x > 0);
    if (e.kind === "partial") assert(at(e.peak).y > 0);
    else {
      assert.equal(at(e.total_begin).amount, e.obscuration);
      assert.equal(at(e.total_end).amount, e.obscuration);
      assert.equal(at(e.peak).ratio > 1, e.kind === "total");
    }
  }
});

test("lunar shadow grows from partial contact to totality and recedes", () => {
  const ctx = load();
  const e = ctx.Astronomy.SearchLunarEclipse(new Date("2028-09-01"));
  const at = m => ctx.eclipseShadow(e, false, +e.peak.date + m * 60000);
  assert.equal(at(0).amount, 1);
  for (const sign of [-1,1]) {
    assert(at(sign * e.sd_partial).amount < 1e-8);
    assert(at(sign * e.sd_total).amount > .99999);
    const halfway = at(sign * (e.sd_total + e.sd_partial) / 2);
    assert(Math.abs(halfway.amount - .5) < 1e-6);
  }
});

test("storm glow builds smoothly from heavy rain and fades during a day change", () => {
  const ctx = load();
  ctx.settings = {weather: {value: true}};
  const hours = [{code: 65, rain: 12}, {code: 95, rain: 12}];
  const tint = t => ctx.weatherTint({hours, t});
  assert.equal(tint(30)[4], 0);
  assert.equal(tint(60)[4], 0.5);
  assert.equal(tint(90)[4], 1);
  loadWeatherScripts(ctx);
  const fade = vm.runInContext("new WeatherFade()", ctx);
  fade.update(null, () => null, tint(90), 0, true);
  fade.update(null, () => null, tint(30), 100, false);
  fade.update(null, () => null, tint(30), 850, false);
  assert.equal(fade.tint[4], 0.5);
});

test("cloud light peaks pink at both horizons and stays golden at midday", () => {
  const ctx = load();
  const band = {rise: .25, set: .75};
  const light = t => ctx.cloudLight(ctx.sunlightAt(band, t).distance, 1);
  for (const t of [360, 1080]) {
    assert.equal(light(t).rose, 1);
    assert.equal(light(t).intensity, 1);
  }
  assert.equal(light(450).rose, .5);
  assert.equal(light(990).rose, .5);
  assert.equal(light(720).rose, 0);
  assert.equal(light(720).intensity, 1);
  assert.equal(light(0).intensity, 0);
  assert.equal(light(1101).intensity, .5);
  assert.equal(ctx.cloudLight(0, 0).intensity, 0);
});

test("tide height controls brightness on a fixed circle with optional metre marks", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const gradients = [], radii = [];
  const c = {
    save() {}, restore() {}, beginPath() {}, stroke() {},
    setLineDash() {},
    arc(x, y, r) { radii.push(r); },
    createConicGradient(start) {
      const stops = [];
      gradients.push({start, stops});
      return {addColorStop(f, color) { stops.push(parseFloat(color.split(",")[3])); }};
    }
  };
  const series = {height: t => Math.cos(t * Math.PI * 4 / 86400000), estimated: () => false};
  ctx.drawSkyTide(c, m => m * Math.PI / 720, {currentDate: new Date(0), currentDayPercentage: .25}, series, false);
  assert.deepEqual(radii, [228]);
  const defaultEdge = gradients.at(-1).stops;
  gradients.length = radii.length = 0;
  ctx.drawSkyTide(c, m => m * Math.PI / 720, {currentDate: new Date(0), currentDayPercentage: .25},
    series, false, null, 0, true, true);
  assert.deepEqual(gradients.at(-1).stops, defaultEdge);
  assert.deepEqual(radii.slice(0, 3), [201, 221, 241]);
  // Half-metre marks at both high tides only.
  assert.deepEqual(radii.slice(3), [211, 231, 211, 231, 228]);
  const [first, second] = gradients.map(g => g.stops);
  assert.ok(first[0] > second[0] && second[0] > 0);
  assert.ok(first[30] > first[60] && second[30] === second[60]);
  assert.ok(first[60] > second[60] && second[60] > 0);
  assert.ok(second[0] > second[60]);
  const {start, stops} = gradients.at(-1);
  assert.equal(start, Math.PI / 2);
  assert.equal(stops[0], 1);
  assert.equal(stops[60], 0);
  assert.equal(stops[120], 1);
  assert.equal(stops[240], stops[0]);
});

test("only total solar eclipses fade to black and recover symmetrically", () => {
  const ctx = load();
  const fade = (phase, kind = "total") => ctx.shadowGeometry(true, phase, .08, kind, 1).blackout;
  assert.equal(fade(0), 1);
  assert.equal(fade(.08), 1);
  assert.equal(fade(.15), fade(-.15));
  assert(Math.abs(fade(.15) - .5) < 1e-8);
  assert.equal(fade(.3), 0);
  assert.equal(fade(0, "annular"), 0);
  assert.equal(fade(0, "partial"), 0);
  assert(!ctx.shadowGeometry(false, 0, .3, "total", 1).blackout);
});

test("hourly cloud shapes use altitude when available and total cover otherwise", () => {
  const ctx = load();
  const hourly = {
    time: [0, 3600], wind_speed_10m: [1,2], wind_direction_10m: [0,90],
    weather_code: [2,2], rain: [0,0], showers: [0,0], snowfall: [0,0],
    cloud_cover: [55,55], cloud_cover_low: [5,45], cloud_cover_mid: [10,20],
    cloud_cover_high: [55,null]
  };
  const [veil, low] = ctx.forecastRows({hourly});
  assert.equal(ctx.cloudShape(veil), "veil");
  assert.equal(ctx.cloudShape(low), "gold");
  assert.equal(low.high, null);
  delete hourly.cloud_cover_high;
  assert.equal(ctx.cloudShape(ctx.forecastRows({hourly})[0]), "gold");
  assert.equal(ctx.cloudShape({cloud:10}), null);
  assert.equal(ctx.cloudShape({cloud:20}), "cells");
  assert.equal(ctx.cloudShape({cloud:70}), "broken");
  assert.equal(ctx.cloudShape({cloud:70}, {cloud:30}), "silver");
  assert.equal(ctx.cloudShape({cloud:90}), "mist");
  assert.equal(ctx.cloudShape({cloud:90, rain:10}), "front");
  assert.equal(ctx.cloudShape({code:95}), "front");
});

test("per-shape cloud weights blend across midnight without changing forecast cover", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const hours = [];
  hours[23] = {cloud: 55, low: 55};
  hours[0] = {cloud: 55, high: 55};
  hours[1] = {cloud: 20, snow: 1};
  const {cover, shapes} = ctx.cloudCoverage(ctx.weatherLayers(hours));
  assert(shapes.get("veil")[0] > .25 && shapes.get("gold")[0] > .25);
  for (let m = 0; m < 1440; m++) {
    const sum = Array.from(shapes.values()).reduce((n, w) => n + w[m], 0);
    assert(Math.abs(sum - cover[m]) < .00001);
  }
});

test("Clock shows the next 24 hours of storms, rain, fog and snow across midnight", () => {
  const ctx = load(), forecast = new ctx.SkyForecast(), events = new ctx.SkyEvents();
  ctx.settings = {weather: {value: true}, waves: {value: false}};
  const midnight = Date.parse("2027-01-02T11:00Z"); // 3 January in Auckland
  forecast.weather.expires = 100;
  forecast.weather.data = Array.from({length: 80}, (_, i) => {
    const h = i - 30;
    return {time: midnight + h * 3600000, temperature: h < 0 ? 20 : 15, uv: 0, visibility: 9000,
      code: [-10, 3, 4, 27].includes(h) ? 95 : h === 6 ? 45 : h === 7 ? 71 : 0,
      rain: h === 4 ? 2 : 0, snow: h === 8 ? 1 : 0};
  });
  const scene = minutes => events.current(clockAt(ctx, new Date(midnight + minutes * 60000).toISOString(),
    "Pacific/Auckland"), -36.85, 174.76, [,,, {rise:.25, set:.75}], forecast, 0);
  for (const minute of [-58, -1, 0, 33, -58]) {
    const s = scene(minute);
    assert.deepEqual(Array.from(s.layers.storms.flat()), [180, 300]);
    assert.deepEqual(Array.from(s.layers.rain.flat()), [180, 240, 2]);
    assert.deepEqual(Array.from(s.layers.fog.flat()), [360, 420]);
    assert.deepEqual(Array.from(s.layers.snow.flat()), [420, 480, 1]);
    assert.equal(s.readingHour.rain, 0);
    assert.equal(s.daily.high.temperature, minute < 0 ? 20 : 15);
  }
  assert.deepEqual(Array.from(scene(195).layers.storms.flat()), [195, 300, 180, 195]);
  assert.deepEqual(Array.from(scene(300).layers.storms.flat()), [180, 240]);
  ctx.settings.weather.value = false;
  assert.equal(scene(-58).layers.storms.length, 0);
});

test("the dial clips partial forecast hours and keeps the 24-hour limit through daylight saving", () => {
  const ctx = load(), forecast = new ctx.SkyForecast();
  const start = Date.parse("2027-03-14T04:00Z");
  const rows = Array.from({length: 26}, (_, i) => ({
    time: start + i * 3600000, code: [0, 24, 25].includes(i) ? 95 : 0, rain: 1
  }));
  const time = start + 15 * 60000;
  const at = zone => {
    const clock = clockAt(ctx, new Date(time).toISOString(), zone);
    const {intervals} = forecast.upcoming(clock, 0, rows);
    return ctx.dialWeather(intervals, time);
  };
  // Delhi starts this window at 09:45. The next day's 09:30 storm
  // occupies only the first 15 minutes of its hour.
  const india = at("Asia/Kolkata");
  assert.deepEqual(Array.from(india.storms.flat()), [585, 630, 570, 585]);
  const ny = at("America/New_York");
  assert.deepEqual(Array.from(ny.storms.flat()), [1395, 1440, 0, 15]);
  assert.ok(!ny.rain.some(([start]) => start === 120));
  for (const layers of [india, ny])
    assert.equal(layers.rain.reduce((sum, [start, end]) => sum + end - start, 0), 1440);
});

test("a storm spanning midnight stays connected and sky colour blends across days", () => {
  const ctx = load(), forecast = new ctx.SkyForecast(), events = new ctx.SkyEvents();
  ctx.settings = {weather: {value: true}, waves: {value: false}};
  const midnight = Date.UTC(2027, 0, 3);
  forecast.weather.expires = 100;
  forecast.weather.data = Array.from({length: 30}, (_, i) => ({
    time: midnight + (i - 3) * 3600000, code: i === 2 || i === 3 ? 95 : 0
  }));
  const scene = m => events.current(clockAt(ctx, new Date(midnight + m * 60000).toISOString()),
    0, 0, [,,, {rise:.25, set:.75}], forecast, 0);
  assert.deepEqual(Array.from(scene(-90).layers.storms.flat()), [1380, 1500]);
  forecast.weather.data = forecast.weather.data.map((row, i) => i === 2 ? {...row, code: 0} : row);
  assert.equal(ctx.weatherTint(scene(0))[4], .5);
  assert.ok(Math.abs(ctx.weatherTint(scene(-1))[4] - ctx.weatherTint(scene(1))[4]) < .06);
});

test("clouds advance with wind, reverse at midnight and leave missing hours clear", () => {
  const ctx = load(), forecast = new ctx.SkyForecast();
  const start = Date.UTC(2026, 11, 20, 11); // Midnight in Auckland
  forecast.weather.expires = 100;
  forecast.weather.data = Array.from({length: 26}, (_, i) => ({
    time: start + i * 3600000, cloud: i === 24 ? 95 : 50, snow: i === 25 ? 1 : 0
  }));
  const at = ms => forecast.upcoming(clockAt(ctx, new Date(start + ms).toISOString(), "Pacific/Auckland"), 0);
  const before = at(-1000);
  const after = at(1000);
  assert.equal(before.cloudLayers.clouds[0][4], "gold");
  assert.equal(after.cloudLayers.clouds[0][4], "mist");
  assert.equal(after.windHours[0].time, start + 86400000);
  assert.deepEqual(after.cloudStart, before.cloudLayers);
  for (const f of [0, .1, .5, .9, .999, .25]) {
    const frame = at(f * 3600000);
    assert.equal(frame.cloudFraction, f);
    assert.deepEqual(frame.cloudStart, before.cloudLayers);
    assert.deepEqual(frame.cloudLayers, after.cloudLayers);
  }
  assert.deepEqual(at(3600000).cloudStart, after.cloudLayers);
  assert.deepEqual(after.cloudLayers.clouds.slice(1), before.cloudLayers.clouds.slice(1));
  assert.deepEqual(Array.from(after.cloudLayers.snow.flat()), [0, 60, 1]);
  assert.deepEqual(at(-1000), before);
  const last = at(25 * 3600000);
  assert.equal(last.cloudLayers.clouds.length, 0);
  assert.equal(last.cloudLayers.snow.length, 0);
});

test("possible rainbow timeline entry opens a short daylight effect after rain", () => {
  const ctx = load(), hour = 3600000;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/weather/timeline.js"), "utf8"), ctx);
  const forecast = new ctx.SkyForecast();
  const time = Date.UTC(2026, 2, 20, 8);
  const rows = [{time, cloud: 40, rain: 1}, {time: time + hour, rain: 0}];
  forecast.weather.data = rows;
  forecast.weather.expires = hour;
  const entries = () => ctx.forecastTimeline(forecast, time - hour, 0, 0, 0);
  assert.equal(entries()[0].label, "Possible rainbow");
  ctx.settings = {weather: {value: true}};
  const events = new ctx.SkyEvents();
  events.eclipse = () => null;
  const scene = minutes => events.current(clockAt(ctx, new Date(time + minutes * 60000).toISOString()),
    0, 0, [null,null,null,{rise:.25,set:.75}], forecast, 0);
  assert.equal(scene(0).kind, "rainbow");
  const strength = m => scene(m).rainbowStrength[0];
  // The next morning enters the dial exactly 24 hours before the event.
  assert.equal(scene(-1441).layers.rainbows.length, 0);
  for (const minutes of [-1440, -1439, -481, -480, -360]) {
    assert.deepEqual(Array.from(scene(minutes).layers.rainbows), [480]);
    assert.equal(scene(minutes).rainbowTimes[0], time);
    assert.equal(strength(minutes), .32);
    assert.notEqual(scene(minutes).kind, "rainbow");
  }
  assert.equal(scene(-1441).layers.rainbows.length, 0);
  assert.ok(strength(-120) > 0 && strength(-120) < strength(-30));
  assert.equal(strength(0), 1);
  assert.equal(strength(2.5), .5);
  for (const minutes of [5, 10, 15, 80, 840, 960]) {
    assert.notEqual(scene(minutes).kind, "rainbow");
    assert.equal(scene(minutes).layers.rainbows.length, 0);
  }
  assert.equal(strength(0), 1);
  rows[1].rain = 1;
  assert.equal(entries().length, 0);
  rows[1].rain = 0;
  rows[0].cloud = 100;
  assert.equal(entries().length, 0);
});

test("meteors move through both fades, with less travel at greater distance", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const near = t => ctx.meteorFlight(1.5, t);
  const far = t => ctx.meteorFlight(.35, t);
  assert.equal(near(0).opacity, 0);
  assert.equal(near(1).opacity, 0);
  assert.ok(near(.1).opacity < near(.3).opacity);
  assert.ok(near(.1).offset > near(.3).offset);
  assert.ok(near(.7).opacity > near(.9).opacity);
  assert.ok(near(.7).offset > near(.9).offset);
  assert.ok(near(0).offset - near(1).offset > far(0).offset - far(1).offset);
});

test("meteor exits finish active flights and reduced motion holds a static shower", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const shower = vm.runInContext("new MeteorShower()", ctx);
  shower.update(0, true, false);
  const first = shower.update(150, true, false);
  const later = shower.update(900, true, false);
  assert.ok(later.length > first.length);
  const leaving = shower.update(1100, false, false);
  assert.deepEqual(leaving, later);
  const exiting = shower.update(1400, false, false);
  assert.ok(exiting[0].offset < later[0].offset);
  assert.ok(exiting[0].opacity < later[0].opacity);
  assert.ok(exiting.every(frame => later.some(old => old.path === frame.path)));
  assert.equal(shower.update(3600, false, false).length, 0);
  assert.equal(shower.active, false);
  const still = shower.update(3700, true, true);
  assert.ok(still.length > 0);
  assert.deepEqual(shower.update(5500, true, true), still);
  assert.equal(shower.active, false);
});

test("UV uses the centre of each preceding hour and respects missing readings", () => {
  const ctx = load(), hour = 3600000;
  const rows = [0, 4, 8, null].map((uv, i) => ({uv, time: hour * i}));
  assert.equal(ctx.uvAt(rows, hour * .5), 4);
  assert.equal(ctx.uvAt(rows, hour), 6);
  assert.equal(ctx.uvAt(rows, hour * 1.5), 8);
  assert.equal(ctx.uvAt(rows, hour * 2), null);
  assert.equal(ctx.uvAt(rows, hour * 4), null);
});

test("wave contour follows local hours and never crosses missing data or distant sea cells", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const payload = {latitude: -36.71, longitude: 174.79,
    hourly: {time: [0, 3600, 7200, 10800], wave_height: [0, 1.6, null, 2],
      sea_surface_temperature: [20.6, 21, null, -1], sea_level_height_msl: [-1, 1, null, 0]}};
  const forecast = new ctx.SkyForecast();
  forecast.marine.data = ctx.marineRows(payload, -36.85, 174.76);
  assert.equal(ctx.marineAt(forecast.marine.data, 1800000, "seaTemperature"), 20.8);
  assert.equal(ctx.marineAt(forecast.marine.data, 5400000, "seaTemperature"), null);
  assert.equal(ctx.marineAt(forecast.marine.data, 10800000, "seaTemperature"), -1);
  forecast.marine.expires = 1000;
  const clock = clockAt(ctx, "1970-01-01T00:00Z", "Pacific/Auckland");
  const hours = forecast.waves(clock, 0);
  assert.equal(ctx.waveHeightAt(hours, 12, "seaLevel"), -1);
  assert.equal(ctx.waveHeightAt(hours, 12.5, "seaLevel"), 0);
  assert.equal(ctx.waveHeightAt(hours, 13.5, "seaLevel"), null);
  assert.equal(ctx.waveHeightAt(hours, 12), 0);
  assert.equal(ctx.waveHeightAt(hours, 12.5), .8);
  assert.equal(ctx.waveHeightAt(hours, 13.5), null);
  assert.equal(ctx.waveHeightAt(hours, 14.5), null);
  assert.equal(forecast.waves(clock, 1000), null);
  assert.equal(ctx.marineRows(payload, -40, 174.76).length, 0);
});

test("marine feed shares location consent and can be disabled separately", () => {
  const ctx = load(), forecast = new ctx.SkyForecast();
  ctx.settings = {forecast:{value:true}, weather:{value:false},
    shareLocation:{value:false}, waves:{value:true}};
  ctx.globals = {DEFAULT_LATITUDE:-36.85, DEFAULT_LONGITUDE:174.76};
  let marine, weather;
  forecast.marine.update = url => { marine = url; };
  forecast.weather.update = url => { weather = url; };
  const refresh = () => forecast.update(-36.8888, 174.1234, 0);
  refresh();
  assert.equal(marine, null);
  ctx.settings.shareLocation.value = true;
  refresh();
  const query = new URL(marine).searchParams;
  assert.equal(query.get("latitude"), "-36.89");
  assert.equal(query.get("longitude"), "174.12");
  assert.equal(query.get("hourly"), "wave_height,sea_level_height_msl,sea_surface_temperature");
  ctx.settings.waves.value = false;
  refresh();
  assert.equal(marine, null);
  assert.match(weather, /uv_index/);
});

test("with constant animation off, meteors hold their position until the shower ends", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const shower = vm.runInContext("new MeteorShower()", ctx);
  shower.update(0, true, false);
  const held = shower.update(4000, true, false);
  assert.equal(held.length, 12);
  assert.equal(shower.active, false);
  assert.deepEqual(shower.update(60000, true, false), held);
  assert.deepEqual(shower.update(61000, false, false), held);
  const exiting = shower.update(61400, false, false);
  assert.ok(exiting.every(f => f.offset < 0 && f.opacity < 1));
  assert.equal(shower.update(63000, false, false).length, 0);
});

test("water stays circular with changing waves, missing hours and low tide", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  let radii, stops;
  const c = {
    save() {}, restore() {}, beginPath() { radii = []; }, stroke() {},
    arc(x, y, radius, start, end) { radii.push([x, y, radius, start, end]); }, setLineDash() {},
    createConicGradient() {
      const values = stops = [];
      return {addColorStop(f, color) { values.push(parseFloat(color.split(",")[3])); }};
    }
  };
  const series = {height: t => Math.cos(t * Math.PI * 4 / 86400000), estimated: () => false};
  const waves = Array.from({length:24}, (_, h) => ({height:h / 6, seaLevel:-Math.cos(h * Math.PI / 6)}));
  const drawMarine = enabled => ctx.drawSkyTide(c, m => m * Math.PI / 720,
    {currentDate:new Date(0),currentDayPercentage:0}, null, false, waves, 0, enabled);
  drawMarine(true);
  assert.equal(stops[0], 0);
  assert.equal(stops[60], 1);
  drawMarine(false);
  assert.equal(stops[0], 0);
  assert.equal(stops[230], 1);
  const missing = waves[12];
  waves[12] = null;
  drawMarine(false);
  assert.ok(stops[100] > stops[105] && stops[105] > 0);
  assert.equal(stops[110], 0);
  assert.equal(stops[130], 0);
  assert.ok(stops[135] > 0 && stops[135] < stops[140]);
  waves[12] = missing;
  const circle = [[0, 0, 228, 0, 2 * Math.PI]];
  assert.deepEqual(radii, circle);
  const draw = () => ctx.drawSkyTide(c, m => m * Math.PI / 720,
    {currentDate:new Date(0),currentDayPercentage:0}, series, false, waves);
  waves.fill({height: 0});
  draw();
  const calm = stops;
  waves[12] = {height: 12};
  draw();
  assert.deepEqual(radii, circle);
  assert.deepEqual(stops, calm);
  assert.equal(stops[0], 1);
  assert.ok(stops[40] > 0); // 25% of the height range
  assert.equal(stops[44], 0);
  assert.equal(stops[60], 0);
  assert.equal(stops[76], 0);
  assert.ok(stops[80] > 0);
  assert.equal(stops[120], 1);
});

test("wave contour rolls through local midnight and reverses without a daily reset", () => {
  const ctx = load(), forecast = new ctx.SkyForecast();
  loadSkyScripts(ctx);
  const midnight = Date.UTC(2026, 11, 20, 11), hour = 3600000;
  forecast.marine.expires = 100;
  forecast.marine.data = Array.from({length: 72}, (_, i) => ({
    time: midnight + (i - 24) * hour, height: i < 24 ? 1 : 3
  }));
  const at = ms => forecast.waves(clockAt(ctx, new Date(midnight + ms).toISOString(), "Pacific/Auckland"), 0);
  const before = at(-1), during = at(0), after = at(1);
  assert.equal(during[20].height, 3);
  assert.equal(during[23].height, 2);
  assert.equal(during[0].height, 3);
  assert.equal(ctx.waveHeightAt(during, 23.5), 2.5);
  for (let i = 0; i < 24; i++)
    assert.ok(Math.abs(before[i].height - after[i].height) < .000001);
  assert.equal(at(-hour / 2)[23].height, 1.3125);
  assert.equal(at(-hour)[23].height, 1);
  assert.deepEqual(at(-1), before);
  assert.equal(at(-2 * hour)[20].height, 3);
});

test("sunlight peaks at the strongest daylight UV interval, with a daylight midpoint fallback", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const hours = Array(24).fill(null);
  const band = {rise: 6/24, set: 20/24};
  assert.equal(ctx.sunlightPeak(band, hours), 13 * 60);
  hours[2] = {uv: 12};
  hours[11] = {uv: 9};
  hours[13] = {uv: 7};
  assert.equal(ctx.sunlightPeak(band, hours), 10 * 60 + 30);
  hours[11].localMinute = 30;
  assert.equal(ctx.sunlightPeak(band, hours), 11 * 60);
  assert.equal(ctx.sunlightPeak({rise: .75, set: .25}, null), 0);
});

test("continuous meteor flights restart, leave smoothly and respect reduced motion", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const shower = vm.runInContext("new MeteorShower()", ctx);
  const pass = t => shower.update(t, true, false, true);
  assert.ok(pass(0).every(f => f.opacity === 0));
  const large = t => pass(t).find(f => f.path[3] === 1.5);
  const first = large(550);
  assert.ok(large(650).offset < first.offset);
  assert.ok(large(1500).offset < first.offset);
  assert.equal(large(2000), undefined);
  assert.notDeepEqual(large(4450).path, first.path);
  const later = pass(60000);
  assert.ok(shower.active);
  assert.deepEqual(shower.update(60000, false, false, true), later);
  assert.equal(shower.update(62000, false, false, true).length, 0);
  const still = shower.update(63000, true, true, true);
  assert.deepEqual(shower.update(65000, true, true, true), still);
  assert.equal(shower.active, false);
});

test("particles fade before recycling and lightning fades between strikes", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const fall = (t, speed) => ctx.fallPhase(0, t, speed, 100);
  assert.equal(fall(0, 50).opacity, 0);
  assert.equal(fall(1, 50).opacity, 1);
  assert.ok(fall(.5, 100).position < fall(.5, 50).position);
  assert.ok(fall(1.999, 50).opacity < .001);
  assert.equal(fall(2, 50).opacity, 0);
  const bolt = ctx.lightningOutline([[0, 0], [1, 10], [0, 20]], 3);
  const width = ([, , dx, dy]) => Math.hypot(dx, dy);
  assert.equal(width(bolt[0]), 0);
  assert.ok(width(bolt[2]) > width(bolt[1]) && width(bolt[1]) > 0);
  assert.equal(ctx.lightningPulse(0, 0), 0);
  assert.equal(ctx.lightningPulse(.09, 0), 1);
  assert.ok(ctx.lightningPulse(2, 0) < .001);
});

test("each cloud style evolves in real time without moving the forecast mask", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const styles = ["gold", "silver", "broken", "veil", "front", "cells", "mist", "sunset"];
  const motions = new Set();
  for (const style of styles) {
    function field(seconds, cover = .8) {
      const pixels = new Uint8ClampedArray(4 * 16 * 16);
      for (let i = 0; i < 256; i++) {
        const x = (i % 16 - 8) * 31, y = ((i >> 4) - 8) * 54;
        ctx.cloudPixel(pixels, i * 4, style, x, y, Math.hypot(x,y), cover, true, seconds);
      }
      return pixels;
    }
    const initial = field(0);
    const differences = seconds => field(seconds).map((v, i) => Math.abs(v - initial[i]));
    const later = differences(2);
    const total = pixels => pixels.reduce((sum, n) => sum + n, 0);
    assert.ok(total(later) > 2500, style);
    assert.ok(total(differences(.016)) < total(later) / 10, style);
    assert.ok(field(2, 0).every((v, i) => i % 4 !== 3 || v === 0), style);
    assert.deepEqual(field(null), field(undefined));
    motions.add(later.join(","));
  }
  assert.equal(motions.size, styles.length);
});

test("cloud shading follows rain intensity and blends across midnight", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const shade = ctx.rainShade([[1380, 1440, 12], [0, 60, 3], [60, 120, .5]]);
  assert.ok(shade[1410] > shade[30] && shade[30] > shade[90] && shade[90] > 0);
  assert.equal(shade[720], 0);
  assert.ok(shade[1320] > 0 && shade[1320] < shade[1380]);
  for (let i = 0; i < 1440; i++)
    assert.ok(Math.abs(shade[i] - shade[(i + 1) % 1440]) < .012);
});

test("blowing snow increases gradually and has an upper bound", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  assert.equal(ctx.blowingSnow(1), 0);
  assert.ok(ctx.blowingSnow(1.1) < .01);
  assert.equal(ctx.blowingSnow(2.25), .5);
  assert.equal(ctx.blowingSnow(9), 1);
});

test("extreme weather styles stay separate from forecast scenes", () => {
  const ctx = load();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/draw/extreme.js"), "utf8"), ctx);
  const styles = vm.runInContext("EXTREME_STYLES", ctx);
  const counts = {Blizzard: 1, Tornado: 5, Cyclone: 10, Hail: 6, "Dust storm": 1};
  assert.deepEqual(Object.keys(styles).sort(), Object.keys(counts).sort());
  assert.deepEqual(Array.from(styles.Blizzard), ["Blowing snow"]);
  assert.deepEqual(Array.from(styles["Dust storm"]), ["Amber front"]);
  for (const [name, options] of Object.entries(styles)) {
    assert.equal(new Set(options).size, counts[name]);
    options.forEach((_, i) => {
      const scene = ctx.extremeScene(name, i);
      assert.ok(scene.example);
      assert.equal(scene.extreme.style, i);
      assert.equal(scene.extreme.name, name);
      assert.ok(scene.extreme.tint.length === 4);
      if (name === "Cyclone" || name === "Dust storm") {
        const [start, end] = scene.extreme.window;
        assert.equal(end - start, name === "Cyclone" ? 480 : 240);
        assert.equal(scene.t, (start + end) / 2);
      }
    });
  }
  assert.equal(ctx.exampleScene(0).extreme, undefined);
});

test("the closing hour notch stays bright throughout sunset and across midnight", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const band = {rise: .25, set: (20 * 60 + 40) / 1440};
  for (const minute of [1200, 1241, 1259.99]) {
    assert.equal(ctx.skyTickColor(84, minute, band), "#f9fafb");
    assert.equal(ctx.skyTickOpacity(21 - minute / 60, false, false, true), 1);
    assert.equal(ctx.skyTickColor(88, minute, band), "#becce0");
  }
  assert.equal(ctx.skyTickColor(0, 1439, band), "#f9fafb");
});

test("sunrise and sunset ticks brighten as the time marker approaches", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const opacity = ctx.skyTickOpacity;
  for (const quarter of [false, true]) {
    for (const nearby of [false, true]) {
      assert.equal(opacity(6, true, quarter, nearby), .5);
      assert.ok(opacity(2, true, quarter, nearby) > .5);
      assert.equal(opacity(2, true, quarter, nearby), opacity(2, false, false, true));
      assert.equal(opacity(1, true, quarter, nearby), 1);
      assert.equal(opacity(0, true, quarter, nearby), 1);
    }
  }
  assert.equal(opacity(6, false, false, false), 1);
  assert.equal(opacity(2, false, true, true), 1);
});

test("lightning changes its path and connects each strike to its selected time", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const edge = u => Math.min(275 / Math.abs(Math.cos(u)), 525 / Math.abs(Math.sin(u)));
  for (const minute of [960, 1170, 0, 720]) {
    const u = minute * Math.PI / 720 + Math.PI / 2;
    const channel = cycle => ctx.lightningChannel(1 + minute * 7919 + cycle * 104729, 181, u, edge);
    const first = channel(1);
    assert.deepEqual(first, channel(1));
    assert.notDeepEqual(first.trunk, channel(2).trunk);
    for (const {trunk, forks} of [first, channel(2)]) {
      assert.deepEqual(Array.from(trunk[0]), [0, 0]);
      const [x, y] = trunk.at(-1);
      assert.ok(Math.hypot(181 + x, y) > edge(u + Math.atan2(y, 181 + x)));
      assert.ok(forks.every(branch => trunk.some(([x,y]) => x === branch[0][0] && y === branch[0][1])));
    }
  }
  assert.ok(ctx.lightningPulse(.41, .54) > ctx.lightningPulse(.41));
});

test("lightning favours both storm edges and varies inside the forecast interval", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  for (const [start, end] of [[0, 60], [960, 1170], [1380, 1440]]) {
    const span = end - start;
    for (const side of [0, 1]) {
      const times = Array.from({length: 20}, (_, i) => ctx.lightningMinute(start, end, side, i));
      assert.ok(times.every(t => t >= start && t <= end));
      const edge = side ? end : start;
      assert.ok(times.includes(edge));
      assert.equal(times.filter(t => Math.abs(t - edge) <= span * .2).length, 16);
      assert.equal(times.filter(t => Math.abs(t - (start + end) / 2) <= span * .25).length, 4);
      assert.ok(new Set(times).size > 12);
    }
  }
});

test("rainbow follows the displayed time during fast jumps and reversals", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const forecast = new ctx.SkyForecast();
  const time = Date.UTC(2026, 2, 20, 9);
  forecast.weather.data = [{time, rain: 1, cloud: 40}, {time: time + 3600000, rain: 0}];
  forecast.weather.expires = 3600000;
  ctx.settings = {weather: {value: true}};
  const events = new ctx.SkyEvents();
  events.eclipse = () => null;
  const draws = [];
  ctx.drawRainbow = (c, w, h, angle, opacity, seconds, glow, dot, opening) =>
    draws.push([angle, opacity, opening]);
  function frame(minutes) {
    const clock = clockAt(ctx, new Date(time + minutes * 60000).toISOString());
    const scene = events.current(clock, -36, 0, [null,null,null,{rise:.25,set:.75}], forecast, 0);
    draws.length = 0;
    ctx.drawRainbows(null, 800, 600, m => m, scene, clock.currentDate, 0, 1);
    return draws.slice();
  }
  assert.equal(frame(-21)[0][2], 1);
  assert.deepEqual(frame(31), []);
  assert.deepEqual(frame(2.5), [[540, .5, .5]]);
  assert.deepEqual(frame(0), [[540, 1, 1]]);
  assert.deepEqual(frame(5), []);
  assert.deepEqual(frame(-1440), [[540, .32, 1]]);
  assert.deepEqual(frame(-1441), []);

  // Two forecasts can share the same dial position on consecutive days.
  forecast.weather.data = [...forecast.weather.data,
    ...forecast.weather.data.map(row => ({...row, time: row.time + 86400000}))];
  assert.deepEqual(frame(0), [[540, 1, 1]]);
  assert.deepEqual(frame(2.5), [[540, .5, .5]]);
  assert.deepEqual(frame(31), [[540, .32, 1]]);
});

test("rainbow preview opacity applies once to the complete image", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const gradient = () => ({addColorStop() {}});
  const layer = {
    createLinearGradient: gradient, createConicGradient: gradient,
    save() {}, restore() {}, translate() {}, scale() {}, fillRect() {}, clearRect() {},
    beginPath() {}, lineTo() {}, fill() {}
  };
  ctx.document = {createElement: () => ({getContext: () => layer})};
  const target = {
    globalAlpha: 1, save() {}, restore() {}, rotate() {}, translate() {}, scale() {},
    drawImage() { assert.equal(this.globalAlpha, .72 * .32); }
  };
  ctx.drawRainbow(target, 800, 600, 0, .32, 0, () => {}, () => {});
});

test("cloud masks reuse the same shape samples and resume full detail after travel", () => {
  const ctx = load();
  let time = 0, samples = 0;
  ctx.performance = {now: () => time};
  const paint = {
    createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
    save() {}, restore() {}, clearRect() {}, putImageData() {}, drawImage() {}
  };
  ctx.document = {createElement: () => ({getContext: () => paint})};
  loadWeatherScripts(ctx);
  ctx.cloudPixel = (pixels, i) => {
    samples++;
    pixels[i+3] = 255;
  };
  const cloud = new ctx.CloudLayer();
  const mask = amount => ({clouds: [[0,1440,amount,false,"mist"]], snow: [], rain: []});
  function render(fast, amount, width = 200, rate = 0, expected = fast ? 160 : 320, level = 0, moving = true, hold = false) {
    samples = 0;
    cloud.update(width, 400, mask(amount), 0, null, false, 0,
      {intensity: 0, rose: 0}, false, mask(.6), .5, moving, fast, rate, level, hold);
    let height;
    cloud.draw({drawImage(canvas) { height = canvas.height; }}, width, 400);
    assert.equal(height, expected);
    return samples;
  }
  const initial = render(false, .8);
  assert.ok(initial > 0 && initial < 3 * 160 * 320);
  assert.equal(render(false, .9), 0);
  assert.ok(render(true, .9) < initial / 4);
  // Keep the coarser grid across small speed changes, in either direction.
  render(true, .9, 200, 120000, 128);
  render(true, .9, 200, -90000, 128);
  render(true, .9, 200, -60000, 160);
  time += 20;
  assert.ok(render(false, .9) < initial / 4);
  // A stall reuses the current pair instead of jumping six fields ahead.
  time += 1200;
  assert.ok(render(false, .9) < initial);
  assert.ok(render(false, .9, 240) > initial);
  render(false, .9, 240, 0, 240, 2);
  render(true, .9, 240, 0, 160, 2);
  render(false, .9, 240, 0, 240, 2);
  render(false, .9, 240, 0, 320, 0);
  // A cached sky reuses both endpoints. No new cloud fields are sampled
  // during a long hold or on the first frame back at full quality.
  time += 50;
  assert.equal(render(false, .9, 240, 0, 320, 0, true, true), 0);
  time += 60000;
  assert.equal(render(false, .9, 240, 0, 320, 0, true, true), 0);
  time += 5000;
  assert.equal(render(false, .9, 240, 0, 320, 0), 0);
  // Static weather keeps full detail when idle, even after reduced animation.
  render(false, .9, 240, 0, 480, 2, false);
  render(true, .9, 240, 120000, 128, 2, false);
  render(false, .9, 240, 0, 480, 2, false);
  render(false, .9, 240, 0, 320, 0);
  cloud.hide();
  assert.ok(render(false, .9) >= initial);
});

test("daily visibility uses local instants and rain uses hours ending through midnight", () => {
  const ctx = load();
  const clock = clockAt(ctx, "2026-12-20T03:00Z", "Pacific/Auckland");
  const start = Date.parse("2026-12-19T11:00Z");
  const rows = Array.from({length: 25}, (_, i) => ({
    time: start + i * 3600000, visibility: i === 24 ? 90000 : 280 + i * 1000,
    rain: i === 0 ? 99 : i === 24 ? 3 : 0, showers: i === 24 ? 1 : 0
  }));
  const daily = ctx.dailyReadings(rows, clock);
  assert.equal(daily.visLow, 280);
  assert.equal(daily.visHigh, 23280);
  assert.equal(daily.rainHigh, 4);
  assert.equal(daily.rainLow, 0);
  assert.equal(ctx.dailyReadings(rows.slice(0, 24), clock).rainHigh, null);
  rows[5].visibility = null;
  assert.equal(ctx.dailyReadings(rows, clock).visLow, null);
  assert.equal(ctx.dailyReadings(rows, clock).rainHigh, 4);
});

test("local temperature range and UV peak follow the selected day and exclude partial days", () => {
  const ctx = load(), hour = 3600000;
  const start = Date.parse("2026-12-19T11:00Z");
  const clock = clockAt(ctx, "2026-12-20T03:00Z", "Pacific/Auckland");
  const rows = Array.from({length: 25}, (_, i) => ({
    time: start + i * hour, temperature: i === 24 ? 99 : i, uv: i === 0 ? 15 : i === 12 ? 11 : 0
  }));
  const {high, low, uv} = ctx.dailyReadings(rows, clock);
  assert.equal(high.temperature, 23);
  assert.equal(high.minute, 1380);
  assert.equal(low.temperature, 0);
  assert.equal(uv, 11);
  assert.equal(ctx.dailyReadings(rows, clock).uvLow, 0);
  assert.equal(ctx.dailyReadings(rows.slice(0, 24), clock).uvLow, null);
  const sunlit = rows.map(row => ({...row, uv: row.uv + 2}));
  assert.equal(ctx.dailyReadings(sunlit, clock).uvLow, 2);
  assert.equal(ctx.instantAt(rows, start + 3.5 * hour, "temperature"), 3.5);
  assert.equal(ctx.dailyReadings(rows.slice(1), clock).high, null);
  assert.equal(ctx.dailyReadings(rows.slice(0, 24), clock).uv, null);
  rows[4].temperature = null;
  assert.equal(ctx.instantAt(rows, start + 3.5 * hour, "temperature"), null);
  assert.equal(ctx.dailyReadings(rows, clock).low, null);
  assert.equal(ctx.forecastHour([{gust: 5}, {gust: 23}], 0).gust, 23);
});

test("sea reading preserves negative levels without direction arrows and handles missing data", () => {
  const ctx = load();
  for (const file of ["draw/sea", "readout"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx);
  const scene = {t: 30, waves: [{seaLevel: -1}, {seaLevel: 0}]};
  assert.equal(ctx.tideReading(scene, null, 0), "-0.5");
  const auckland = {lat: -36.85, lon: 174.76};
  const offset = ctx.chartDatumOffset(auckland);
  assert.equal(offset, 1.94);
  assert.equal(ctx.chartDatumOffset({lat: -36.92, lon: 174.76}), null);
  assert.equal(ctx.chartDatumOffset(auckland, "0"), 0);
  assert.equal(ctx.tideReading(scene, null, 0, offset), "1.4");
  assert.equal(ctx.tideReading(scene, {height: () => -1, estimated: () => true}, 0, offset), "≈0.9");
  scene.waves.reverse();
  assert.equal(ctx.tideReading(scene, null, 0), "-0.5");
  scene.waves[1] = null;
  assert.equal(ctx.tideReading(scene, null, 0, offset), "");
});

test("cached clouds resume at the held phase and limit catch-up after a stall", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const motion = new ctx.CloudMotion();
  motion.advance(1000);
  motion.advance(1016);
  const phase = motion.seconds;
  motion.advance(1049, 0, true);
  motion.advance(75000, 0, true);
  motion.advance(90000);
  assert.equal(motion.seconds, phase);
  motion.advance(90016);
  assert.ok(Math.abs(motion.seconds - phase - .016) < 1e-6);
  motion.advance(92016);
  assert.ok(Math.abs(motion.seconds - phase - .116) < 1e-6);
});

test("cloud motion speeds up with playback, reverses and eases back to live speed", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const motion = new ctx.CloudMotion();
  let now = 0;
  motion.advance(now);
  function run(rate) {
    const start = motion.seconds;
    for (let i = 0; i < 50; i++) motion.advance(now += 20, rate);
    return motion.seconds - start;
  }
  assert.ok(Math.abs(run(0) - 1) < 1e-6);
  const playback = run(7199);
  assert.ok(playback > 3 && playback < 4);
  const jump = run(1e9);
  assert.ok(jump > playback && jump < 8);
  assert.ok(run(-1e9) < -5);
  assert.ok(run(-1e9) < -7);
  assert.ok(motion.seconds < 0);
  assert.equal(ctx.cloudSlot(-1), 2);
  assert.equal(ctx.cloudSlot(-3), 0);
  run(0);
  assert.ok(Math.abs(motion.speed - 1) < .001);
});

test("tide rolls forward immediately behind the marker without changing the selected sea reading", () => {
  const ctx = load();
  for (const file of ["draw/sea", "readout"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx);
  const hour = 3600000;
  const rows = Array.from({length: 28}, (_, i) => ({
    time: i * hour, height: i < 24 ? 1 : 3, seaLevel: i < 24 ? -.5 : 1.5
  }));
  const at = time => ctx.marineAt(rows, time, "seaLevel");
  const point = age => ctx.rollingHeight(at, hour * (1 + age), 1 - age / 24);
  assert.equal(point(0), -.5);
  assert.ok(point(.1) > -.5);
  assert.ok(Math.abs(point(.5) + .1875) < 1e-9);
  assert.ok(Math.abs(point(1) - .5) < 1e-9);
  assert.equal(point(2), 1.5);
  const time = hour * 1.5;
  assert.equal(ctx.rollingHeight(at, time, 0), ctx.rollingHeight(at, time, 1));
  const scene = {marineRows: rows, waves: Array(24).fill({height: 2, seaLevel: .5}), t: 90};
  assert.equal(ctx.selectedMarineAt(scene, time, "height"), 1);
  assert.equal(ctx.tideReading(scene, null, time), "-0.5");
  assert.equal(ctx.marineAt(rows, -hour, "height"), null);
});

test("weather repeats outside forecast coverage without changing live data or timeline events", () => {
  const ctx = load(), forecast = new ctx.SkyForecast(), hour = 3600000;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/weather/timeline.js"), "utf8"), ctx);
  const start = Date.UTC(2026, 11, 20);
  const rows = Array.from({length: 72}, (_, i) => ({
    time: start + i * hour, cloud: 65, code: 2, temperature: i % 24,
    speed: 9, from: 270, uv: 4, rain: 0, showers: 0
  }));
  forecast.weather.data = rows;
  forecast.weather.expires = 100;
  ctx.settings = {weather:{value:true}};
  const events = new ctx.SkyEvents();
  const scene = days => events.current(clockAt(ctx, new Date(start + days * 24 * hour).toISOString()),
    0, 0, [null,null,null,{rise:.25,set:.75}], forecast, 0);
  for (const days of [-500, 500]) {
    const example = scene(days);
    assert.equal(example.simulated, true);
    assert.equal(example.uv, 0);
    assert.equal(example.temperature, 0);
    assert.ok(example.windHours.every(Boolean));
    assert.equal(example.cloudLayers.clouds.length, 24);
    assert.deepEqual(scene(days).hours, example.hours);
    assert.equal(scene(1).simulated, false);
    assert.equal(forecast.rows, rows);
  }
  assert.equal(ctx.forecastTimeline(forecast, start + 500 * 24 * hour, 0, 0, 0).length, 0);
  assert.ok(rows.every(row => !row.simulated));
  forecast.weather.data = null;
  assert.equal(scene(500).simulated, false);
});

test("daylight blue follows UV, preserves twilight and falls back to solar noon", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const tint = ctx.daylightTint;
  assert.equal(tint(8, 8, -120, 720), 0);
  assert.equal(tint(0, 8, 0, 720), 0);
  assert.ok(tint(1, 8, 120, 720) < 0);
  assert.ok(tint(8, 8, 320, 720) > tint(4, 8, 360, 720));
  assert.ok(tint(3, 3, 210, 900) < tint(9, 9, 360, 720));
  assert.ok(tint(null, null, 360, 720) > tint(null, null, 120, 720));
});

test("saved feeds survive reload and failures, but never cross locations or disabled feeds", async () => {
  const ctx = load();
  const store = new Map();
  ctx.localStorage = {getItem: k => store.get(k), setItem: (k,v) => store.set(k,v)};
  let calls = 0;
  const parse = value => {
    if (!Number.isFinite(value.height)) throw Error("bad feed");
    return value;
  };
  ctx.fetch = async () => { calls++; return {ok:true, json:async () => ({height:1.2})}; };
  for (const name of ["weather", "marine", "aurora"]) {
    const original = new ctx.SkyFeed(name);
    await original.update("here", parse, 100, 0);
    assert.equal(original.saved(10), false);
    const restored = new ctx.SkyFeed(name);
    restored.update("here", parse, 100, 10);
    assert.equal(restored.data.height, 1.2);
    assert.equal(restored.saved(10), true);
  }
  assert.equal(calls, 3);
  assert.equal(store.size, 3);
  ctx.fetch = async () => { throw Error("offline"); };
  const offline = new ctx.SkyFeed("weather");
  await offline.update("here", parse, 100, 500);
  assert.equal(offline.data.height, 1.2);
  assert.ok(offline.failed && !offline.saved(500) && !offline.usable(500));
  await offline.update("elsewhere", parse, 100, 510);
  assert.equal(offline.data, null);
  offline.update(null);
  assert.equal(offline.data, null);
  assert.equal(offline.saved(510), false);
  ctx.localStorage = {getItem: () => "{", setItem: () => {throw Error("quota");}};
  ctx.fetch = async () => ({ok:true, json:async () => ({height:2})});
  await offline.update("here", parse, 100, 600);
  assert.equal(offline.data.height, 2);
  assert.equal(offline.failed, false);
});

test("Map shows only fresh data for the settled location and selected instant", () => {
  const ctx = load(), forecast = new ctx.SkyForecast(), events = new ctx.SkyEvents();
  ctx.settings = {weather:{value:true}, waves:{value:true}};
  const start = Date.UTC(2026, 11, 20, 0);
  const clock = clockAt(ctx, "2026-12-20T01:20Z", "Asia/Kathmandu");
  const scene = (now, locating = false) => events.current(clock, 27, 85, [,,, {rise:.25,set:.75}],
    forecast, now, {mapMode:true, locating});
  forecast.demo = true;
  forecast.weather.failed = true;
  forecast.waves = () => assert.fail("Map must not calculate a Clock wave contour");
  const missing = s => {
    assert.equal(s.simulated, false);
    assert.equal(s.readingHour, null);
    assert.equal(s.temperature, null);
    assert.equal(s.visibility, null);
    assert.equal(s.uv, null);
    assert.equal(s.waves, null);
    assert.equal(s.marineRows, null);
    assert.ok(s.hours.every(row => !row));
  };
  missing(scene(0));
  forecast.weather.data = Array.from({length: 6}, (_, i) => ({
    time:start + i * 3600000, speed:10 + i, gust:15 + i, rain:i, showers:.5,
    uv:5, temperature:18, visibility:25000
  }));
  forecast.weather.expires = 100;
  forecast.marine.data = forecast.weather.data.map(({time}) => ({time, height:2, seaLevel:.8}));
  forecast.marine.expires = 50;
  const live = scene(1);
  assert.equal(live.readingHour.speed, 11);
  assert.equal(live.readingHour.gust, 17);
  assert.equal(live.readingHour.rain, 2.5);
  assert.equal(live.temperature, 18);
  assert.equal(live.uv, 5);
  assert.equal(live.visibility, 25000);
  assert.equal(live.marineRows[0].seaLevel, .8);
  assert.equal(live.waves, null);
  for (const file of ["draw/sea", "readout"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx);
  assert.equal(ctx.selectedMarineAt(live, +clock.currentDate, "height"), 2);
  missing(scene(2, true));
  assert.equal(scene(50).waves, null);
  assert.equal(scene(50).temperature, 18);
  missing(scene(100));
  clock.update("Asia/Kathmandu", start + 24 * 3600000);
  missing(scene(3));
});

test("recent location forecasts are reused by URL and expire independently", async () => {
  const ctx = load(), feed = new ctx.SkyFeed();
  const calls = [];
  ctx.fetch = async url => {
    calls.push(url);
    return {ok:true, json:async () => [{time:0, url}]};
  };
  const visit = (url, now) => feed.update(url, data => data, 100, now);
  await visit("first", 0);
  await visit("second", 10);
  await visit("first", 20);
  assert.equal(feed.rowsAt(20, 0)[0].url, "first");
  assert.deepEqual(calls, ["first", "second"]);
  await visit("second", 30);
  ctx.fetch = async () => { throw Error("offline"); };
  await visit("first", 300);
  assert.equal(feed.rowsAt(300, 0), null);
  await visit("second", 301);
  assert.equal(feed.rowsAt(301, 0)[0].url, "second");
  assert.equal(feed.rowsAt(310, 0), null);
});

test("a failed first forecast shows sample weather without creating forecast events", () => {
  const ctx = load();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/weather/timeline.js"), "utf8"), ctx);
  const forecast = new ctx.SkyForecast();
  const clock = clockAt(ctx, "2026-12-20T15:00Z");
  ctx.settings = {weather:{value:true}};
  forecast.weather.failed = true;
  const scene = new ctx.SkyEvents().current(clock, 0, 0, [,,, {rise:.25,set:.75}], forecast, 0);
  assert.ok(scene.simulated);
  assert.ok(scene.hours.every(row => Number.isFinite(row.temperature)));
  assert.equal(forecast.weather.data, undefined);
  assert.equal(ctx.forecastTimeline(forecast, +clock.currentDate, 0, 0, 0).length, 0);
});

test("central Auckland uses a labelled weather and sea demo after saved data expires", () => {
  const ctx = load();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/settings/globals.js"), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/weather/timeline.js"), "utf8"), ctx);
  ctx.globals = new ctx.Globals();
  ctx.settings = {forecast:{value:true}, weather:{value:true}, waves:{value:true},
    geolocation:{value:false}, shareLocation:{value:false}};
  const forecast = new ctx.SkyForecast();
  const clock = clockAt(ctx, "2026-12-20T01:00Z", "Pacific/Auckland");
  const events = new ctx.SkyEvents();
  const scene = now => events.current(clock, -36.85, 174.76, [,,, {rise:.25,set:.75}], forecast, now);
  for (const feed of [forecast.weather, forecast.marine]) feed.update = url => {feed.url = url;};
  forecast.update(ctx.globals.DEFAULT_LATITUDE, ctx.globals.DEFAULT_LONGITUDE, 0);
  for (const feed of [forecast.weather, forecast.marine]) {
    assert.match(feed.url, /latitude=-36\.85&longitude=174\.76/);
    feed.data = Array.from({length: 49}, (_, i) => ({
      time: +clock.currentDate + (i - 16) * 3600000, code: 95, temperature: -20, height: 9
    }));
    feed.restored = true;
    feed.expires = 3 * 3600000;
  }
  const fresh = scene(forecast.weather.expires - 1);
  assert.ok(fresh.saved && !fresh.simulated);
  assert.equal(fresh.temperature, -20);
  const demo = scene(forecast.weather.expires);
  assert.ok(!demo.saved && demo.simulated);
  assert.ok(demo.temperature > 0);
  assert.ok(demo.waves.every(row => row.height < 9 && Number.isFinite(row.seaLevel)));
  assert.ok(demo.hours.every(row => row.simulated));
  assert.equal(ctx.forecastTimeline(forecast, +clock.currentDate, -36.85, 174.76, forecast.weather.expires).length, 0);
});

test("only the initial daytime demo gets one shower and rainbow", () => {
  const ctx = load(), forecast = new ctx.SkyForecast(), events = new ctx.SkyEvents();
  ctx.settings = {weather:{value:true}, waves:{value:true}};
  events.eclipse = () => null;
  forecast.weather.failed = true;
  const band = {rise:.25, set:.75};
  const scene = minute => events.current(clockAt(ctx, new Date(Date.UTC(2026,11,20,0,minute)).toISOString()),
    0, 0, [,,,band], forecast, 0);
  const first = scene(390);
  const [bow] = first.layers.rainbows;
  assert.equal(bow, 480);
  assert.ok(first.layers.rain.some(([lo, hi, amount]) => lo < bow && hi >= bow && amount >= 2.5));
  assert.equal(scene(465).layers.rainbows[0], bow);
  assert.ok(scene(482).rainbowStrength[0] < first.rainbowStrength[0]);
  for (const minute of [486, 720, 1050, 390, 1440 + 390]) {
    assert.equal(scene(minute).layers.rainbows.length, 0);
  }
  for (const start of [30, 390]) {
    const session = new ctx.SkyEvents();
    session.eclipse = () => null;
    const view = m => session.current(clockAt(ctx, new Date(Date.UTC(2026,11,20,0,m)).toISOString()),
      0, 0, [,,,band], forecast, 0);
    assert.equal(view(start).layers.rainbows.length, start === 30 ? 0 : 1);
    assert.equal(view(1440 + 390).layers.rainbows.length, 0);
    assert.equal(view(390).layers.rainbows.length, 0);
  }
  assert.equal(ctx.demoRainbowMinute({rise:.875, set:.125}, 1430), 120);
  ctx.settings.weather.value = false;
  assert.equal(scene(450).layers.rainbows.length, 0);
  ctx.settings.weather.value = true;
  forecast.weather.failed = false;
  forecast.weather.expires = 100;
  forecast.weather.data = Array.from({length:25}, (_, i) => ({time: Date.UTC(2026,11,20,i), rain:0}));
  forecast.marine.url = "offline";
  forecast.marine.failed = true;
  const live = scene(450);
  assert.ok(live.simulated);
  assert.equal(live.layers.rain.length, 0);
  assert.equal(live.layers.rainbows.length, 0);
});

test("demo tide advances across days and yields to marine coverage", () => {
  const ctx = load(), forecast = new ctx.SkyForecast(), events = new ctx.SkyEvents();
  ctx.settings = {weather:{value:true}, waves:{value:true}};
  forecast.demo = true;
  const start = Date.UTC(2026,11,20,11), hour = 3600000;
  const scene = h => events.current(clockAt(ctx, new Date(start + h * hour).toISOString(), "Pacific/Auckland"),
    -36.85, 174.76, [,,, {rise:.25,set:.75}], forecast, 0);
  const before = scene(-1), after = scene(0);
  const level = (s, h) => s.marineRows.find(row => row.time === start + h * hour).seaLevel;
  assert.ok(after.simulated && after.waves.every(row => Number.isFinite(row.seaLevel)));
  assert.equal(level(before, 0), level(after, 0));
  assert.notEqual(level(after, 0), level(after, 24));
  assert.ok(level(after, 4) - level(after, 10) > 1);
  forecast.marine.expires = 100;
  forecast.marine.data = Array.from({length:48}, (_, i) => ({time:start + i * hour, height:1, seaLevel:2}));
  assert.equal(scene(3).marineRows, forecast.marine.data);
  assert.equal(level(scene(72), 72), ctx.demoSeaLevel(start + 72 * hour));
  assert.equal(scene(3).marineRows, forecast.marine.data);
  forecast.marine.data = [];
  assert.equal(scene(3).waves, null);
});

test("the glow starts at sunrise and fades last at sunset", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const band = {rise: .25, set: .75};
  const at = minute => {
    const {distance, edge} = ctx.sunlightAt(band, minute);
    const progress = ctx.skyEase((distance + 12) / 24);
    return [0, .5, 1].map(f => ctx.sunlightSweep(progress, f, edge === band.set * 1440));
  };
  assert.deepEqual(at(348), [0, 0, 0]);
  assert.deepEqual(at(372), [1, 1, 1]);
  assert.deepEqual(at(360), at(1080).reverse());
  const [left, centre, right] = at(360);
  assert.ok(left > centre && centre > right);
  assert.deepEqual(at(1068), [1, 1, 1]);
  assert.deepEqual(at(1092), [0, 0, 0]);
});

test("rainbow windows select the brightest rainy hour and allow a weaker clearing", () => {
  const {rainbowWindows} = load();
  const row = (hour, directSun, rain = 1, cloud = 90) =>
    ({time: Date.UTC(2026, 2, 20, hour), directSun, rain, cloud});
  const peaks = rainbowWindows([row(7, 120), row(8, 190), row(12, 700)], 0, 0);
  assert.equal(peaks.length, 1);
  assert.equal(peaks[0].directSun, 190);
  assert.equal(rainbowWindows([row(7, 60, 1, 50), row(8, 300, 0)], 0, 0).length, 1);
  assert.equal(rainbowWindows([row(7, 20, 1, 50), row(8, 300, 0)], 0, 0).length, 0);
});

test("Auckland lunar arc crosses midnight and uses the local calendar date", () => {
  const ctx = load();
  const clock = clockAt(ctx, "2026-12-24T13:00Z", "Pacific/Auckland");
  const {crossings, spans} = ctx.moonWindow(clock, -36.85, 174.76);
  assert.equal(crossings[0].type, "set");
  assert.equal(crossings[1].type, "rise");
  assert.equal(spans.length, 2);
  assert.equal(spans[0][0], 0);
  assert.equal(spans[1][1], 1440);
  for (const {minute, type} of crossings) {
    const midnight = Date.parse("2026-12-25T00:00:00+13:00");
    const altitude = delta => ctx.SunCalc.getMoonPosition(new Date(midnight + (minute + delta) * 60000), -36.85, 174.76).altitude;
    assert.equal(altitude(-10) > 0, type === "set");
    assert.equal(altitude(10) > 0, type === "rise");
  }
});

test("Map keeps forecast readings without building Clock weather or rainbow overlays", () => {
  const ctx = load(), forecast = new ctx.SkyForecast(), events = new ctx.SkyEvents();
  ctx.settings = {weather:{value:true}, waves:{value:false}};
  const clock = clockAt(ctx, "2026-12-20T12:00Z");
  const time = +clock.currentDate;
  forecast.weather.data = Array.from({length:24}, (_, i) => ({
    time:time + (i - 12) * 3600000, rain:12, speed:17, cloud:90, code:95, snow:1
  }));
  forecast.weather.expires = time + 3600000;
  forecast.rainbows = () => [{time, minute:720}];
  const render = mapMode => events.current(clock, 0, 0, [,,, {rise:.25, set:.75}], forecast, time, {mapMode});
  for (const mode of [false, true, false]) {
    const scene = render(mode);
    assert.equal(scene.readingHour.rain, 12);
    assert.equal(scene.readingHour.speed, 17);
    if (mode) {
      assert.ok(Object.values(scene.layers).every(layer => layer.length === 0));
      assert.equal(scene.kind, "clear");
    } else {
      assert.equal(scene.layers.rainbows[0], 720);
      assert.ok(scene.layers.rain.length && scene.layers.clouds.length);
    }
  }
});

test("fast travel clears precipitation and meteor trails within 90 ms even when the jump ends", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const fade = vm.runInContext("new WeatherFade()", ctx);
  const tint = [0, 0, 0, 0];
  fade.update("rain", () => ({}), tint, 0, true);
  fade.update(null, () => null, tint, 100, false, true);
  fade.update(null, () => null, tint, 145, false);
  assert.equal(fade.progress, .5);
  fade.update(null, () => null, tint, 190, false);
  assert.equal(fade.previous, null);
  const shower = vm.runInContext("new MeteorShower()", ctx);
  shower.update(0, true, false, true);
  assert.ok(shower.update(600, false, false, true, true).length);
  assert.equal(shower.update(690, false, false, true).length, 0);
});

test("lunar track joins midnight spans and fades only missing endpoints", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const moon = ctx.lunarTrack({spans:[[0, 300], [1200, 1440]], crossings:[
    {type:"set", minute:300}, {type:"rise", minute:1200}
  ]});
  assert.equal(moon.length, 540);
  assert.equal(moon.centre, 1470);
  const next = ctx.lunarTrack({spans:[[0, 360]], crossings:[{type:"set", minute:360}]});
  const frame = ctx.interpolateTrack(moon, next, .5);
  assert.equal(frame.centre, 1545);
  assert.equal(frame.riseDot, .5);
  assert.equal(frame.setDot, 1);
  assert.equal(frame.length, 450);
});

test("solar tracks cross midnight by the short path and handle polar days", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const before = ctx.solarTrack({rise:.75, set:.25});
  const after = ctx.solarTrack({rise:.8, set:.4});
  const frame = ctx.interpolateTrack(before, after, .25);
  assert.ok(Math.abs(frame.centre - 1476) < 1e-6);
  assert.ok(Math.abs(frame.length - 756) < 1e-6);
  const polar = full => ctx.solarTrack({missing:true, full});
  assert.equal(ctx.interpolateTrack(before, polar(true), .5).length, 1080);
  assert.equal(ctx.interpolateTrack(before, polar(false), .5).length, 360);
});

test("arcs follow the selected instant continuously in either direction across midnight and DST", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const tracks = vm.runInContext("new DialTracks()", ctx);
  const sun = new ctx.SunCalcWrapper();
  const lat = -36.85, lon = 174.76;
  function at(time) {
    const clock = clockAt(ctx, new Date(time).toISOString(), "Pacific/Auckland");
    sun.updateGregorian(clock, lat, lon);
    return tracks.at(clock, {lat, lon, band:sun.result[3], moon:ctx.moonWindow(clock, lat, lon)});
  }
  for (const iso of ["2026-12-24T11:00Z", "2026-04-04T14:00Z", "2026-09-26T14:00Z"]) {
    const time = Date.parse(iso);
    const left = at(time - 1000), right = at(time + 1000);
    const later = at(time + 3600000);
    for (const track of [v => v.sun, v => v.moons[0]]) {
      assert.ok(Math.abs(ctx.arcDelta(track(left).centre, track(right).centre)) < .01);
      assert.ok(Math.abs(track(left).length - track(right).length) < .01);
      assert.notEqual(track(right).length, track(later).length);
    }
    assert.deepEqual(at(time - 1000), left);
  }
});

test("separate lunar intervals stay separate on a day with three crossings", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const moon = {spans:[[0, 10], [700, 1420]], crossings:[
    {type:"set", minute:10}, {type:"rise", minute:700}, {type:"set", minute:1420}
  ]};
  assert.equal(ctx.lunarTrack(moon).length, 10);
  assert.equal(ctx.lunarTrack(moon).riseDot, 0);
  assert.equal(ctx.lunarTrack(moon, 1).length, 720);
  assert.equal(ctx.lunarTrack(moon, 1).riseDot, 1);
});

test("moon strokes leave the entire sun arc clear without moving either moon dot", () => {
  const ctx = load();
  loadSkyScripts(ctx);
  const track = (from, to) => ({centre:(from + to) * 30, length:(to - from) * 60, riseDot:1, setDot:1});
  const day = track(6, 18);
  function check(from, to, sun, expected) {
    const moon = Object.freeze(track(from, to));
    const actual = Array.from(ctx.nightSegments(moon, sun), pair => Array.from(pair, m => m / 60));
    assert.deepEqual(actual, expected);
    assert.deepEqual(moon, track(from, to));
  }
  check(4, 21, day, [[4, 6], [18, 21]]);
  check(9, 12, day, []);
  check(16, 32, day, [[18, 30]]);
  check(0, 24, track(20, 28), [[4, 20]]);
  check(4, 21, track(0, 0), [[4, 21]]);
  check(4, 21, track(0, 24), []);
});

test("the cloud worker produces the same pixels as the strip renderer", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const worker = vm.createContext({self: {}});
  const draw = path.join(__dirname, "../js/draw");
  worker.importScripts = (...names) => {
    for (const name of names) vm.runInContext(fs.readFileSync(path.join(draw, name), "utf8"), worker);
  };
  vm.runInContext(fs.readFileSync(path.join(draw, "cloud-worker.js"), "utf8"), worker);
  const painter = new ctx.CloudPainter();
  const previous = new Map();
  for (const mapMode of [false, true]) for (const live of [true, false]) {
    const spec = {mapMode, width: 74, height: 48, rotation: .32, moving: true, live, detail: 320,
      layers: {clouds: [[0, 720, .8, false, "gold"], [720, 1440, .9, true, "front"]], snow: [], rain: []}};
    const image = {data: new Uint8ClampedArray(spec.width * spec.height * 4)};
    const paint = painter.create(spec);
    paint(image, 0, 17, -1.2);
    paint(image, 17, 48, -1.2);
    let result;
    worker.self.postMessage = data => result = data;
    worker.self.onmessage({data: {id: 12, index: -6, spec}});
    assert.equal(result.id, 12);
    assert.ok(image.data.some(Boolean));
    assert.deepEqual(Buffer.from(result.pixels), Buffer.from(image.data));
    if (mapMode) assert.notDeepEqual(image.data, previous.get(live));
    previous.set(live, image.data);
  }
});

test("cloud work stays bounded and falls back after a worker failure", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  let worker;
  ctx.Worker = class {
    constructor() { worker = this; }
    postMessage() {}
    terminate() { this.stopped = true; }
  };
  const queue = new ctx.CloudQueue();
  let replies = 0;
  const submit = () => queue.submit({}, 1, () => replies++);
  assert.ok(submit() && submit());
  assert.equal(submit(), false);
  worker.onmessage({data: {id: 2}});
  assert.ok(submit());
  worker.onerror();
  worker.onmessage({data: {id: 1}});
  assert.equal(replies, 1);
  assert.ok(worker.stopped);
  assert.equal(submit(), false);
});

test("rolling the forecast in either direction keeps the sky live and preserves storm timing", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  const fade = vm.runInContext("new WeatherFade()", ctx);
  const tint = [0, 0, 0, 0];
  let now = 0;
  const draw = (minute, storms, fast = false) => {
    fade.forecast(String(minute), phases => ({minute, phases}), tint, now, now === 0,
      fast, minute * 60000, "", storms, 0);
    now += 50;
  };
  draw(1438, [[1438, 1500], [260, 300]]);
  for (const minute of [1439, 1440, 1441, 1440, 1439]) {
    draw(minute, [[minute % 1440, minute >= 1440 ? 60 : 1500], [260, 300]]);
    assert.equal(fade.image.minute, minute);
    assert.deepEqual(fade.image.phases, [1438, 260]);
    assert.equal(fade.previous, null);
    assert.equal(fade.progress, 1);
  }
  draw(1550, [], true);
  assert.equal(fade.previous.minute, 1439);
  assert.equal(fade.progress, 0);
  draw(1551, []);
  draw(1552, []);
  assert.equal(fade.previous, null);
  assert.equal(fade.progress, 1);
});

test("clipping a forecast leaves retained rain, snow and fog samples on their original paths", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  for (const density of [.2, 2.5, .55]) {
    const samples = (start, end) => Array.from(ctx.weatherSamples(start, end, density, 37),
      ({minute, rand}) => [minute, rand(), rand()]);
    const full = samples(120, 180);
    assert.ok(full.length > 0);
    assert.deepEqual(samples(129, 175), full.filter(([minute]) => minute >= 129 && minute < 175));
    assert.deepEqual([...samples(120, 133), ...samples(133, 180)], full);
  }
});

test("lightweight storms pulse between frames and reduced motion stays still", () => {
  const ctx = load();
  loadWeatherScripts(ctx);
  let strokes = 0;
  const c = new Proxy({fill() { strokes++; }, createRadialGradient() {return {addColorStop() {}};}}, {
    get: (target, key) => target[key] ?? (() => {})
  });
  ctx.document = {createElement: () => ({getContext: () => c})};
  const layers = {rain: [], snow: [], fog: [], storms: [[0, 60]]};
  const render = light => ctx.weatherCanvas(400, 800, m => m / 720 * Math.PI, layers, "storm", 0, false, null, 0, null, light);
  const light = render(true);
  assert.equal(strokes, 0);
  light.paintLight(c, .09);
  assert.ok(strokes > 0);
  strokes = 0;
  light.paintLight(c, 1.6);
  assert.equal(strokes, 0);
  const still = render(false);
  assert.ok(strokes > 0);
  assert.equal(still.paintLight, undefined);
  assert.equal(still.paintFrame, undefined);
});
