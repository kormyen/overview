const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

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
  for (const file of ["time/timegregorian", "weather/forecast", "weather/scenes", "weather/events"]) {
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
    sky: { value: true },
    forecast: { value: true },
    events: { value: false },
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
    sky: { value: true },
    forecast: { value: true },
    events: { value: false },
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
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/draw/weather.js"), "utf8"), ctx);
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
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/draw/weather.js"), "utf8"), ctx);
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

test("wind turns through north, changes strength, and respects reduced motion", () => {
  const ctx = load();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8"), ctx);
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
  assert(list.some(e => e.label === "Geminids"));
  assert(!list.some(e => e.label === "Perseids"));
  for (const {time, label} of list) {
    const clock = clockAt(ctx, new Date(time).toISOString(), "Pacific/Auckland");
    const date = clock.currentDate;
    const day = ctx.SunCalc.getPosition(date, lat, lon).altitude > 0;
    if (label === "Geminids") {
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
