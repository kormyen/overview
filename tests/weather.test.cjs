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

test("one bolt pair per storm, rainbow only after a daylight clearing", () => {
  const ctx = load(),
    rows = [];
  rows[8] = rows[9] = { code: 95, rain: 3, cloud: 95 };
  rows[10] = rows[22] = { rain: 0, cloud: 20 };
  rows[21] = { rain: 1 };
  const layers = ctx.weatherLayers(rows, { rise: 0.25, set: 0.75 });
  assert.deepEqual(Array.from(layers.storms.flat()), [480, 600]);
  assert.deepEqual(Array.from(layers.rainbows), [615]);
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
