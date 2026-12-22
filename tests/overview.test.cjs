const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function load() {
  const cache = new Map();
  const context = vm.createContext({
    SunCalc: require("../js/lib/suncalc.js"),
    URLSearchParams, AbortController, setTimeout, clearTimeout,
    globals: {STORAGE_DATA_TIDE: "tides"},
    localStorage: {getItem: k => cache.get(k) ?? null, setItem: (k,v) => cache.set(k,v)}
  });
  for (const file of ["data/time/timegregorian", "data/sun/suncalcwrapper",
    "data/tide/stormglasswrapper", "draw/drawshared", "data/weather/scenes", "draw/graduations"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), context);
  }
  vm.runInContext("Object.assign(this, {TideSeries, StormglassWrapper})", context);
  return context;
}

test("Auckland noon remains halfway around the dial on both DST changes", () => {
  const {TimeGregorian, SunCalcWrapper} = load();
  const clock = new TimeGregorian(new Date());
  clock.offset = 0;
  const sun = new SunCalcWrapper();
  for (const instant of ["2026-04-05T00:00Z", "2026-09-26T23:00Z"]) {
    const t = Date.parse(instant);
    clock.update("Pacific/Auckland", t - 10 * 3600000);
    assert.equal(+clock.noon, t);
    clock.update("Pacific/Auckland", t);
    assert.equal(clock.currentDayPercentage, .5);
    clock.update("Pacific/Auckland", t + 60000);
    sun.updateGregorian(clock, -36.85, 174.76);
    assert.equal(+clock.currentDate, t + 60000);
    const bands = sun.result;
    assert.ok(bands[3].rise > .18 && bands[3].rise < .35);
    sun.updateGregorian(clock, -36.85, 174.76);
    assert.equal(sun.result, bands);
    sun.updateGregorian(clock, -36.85, 173);
    assert.notEqual(sun.result, bands);
  }
});

test("zone change crosses leap day without changing the instant", () => {
  const {TimeGregorian} = load();
  const c = new TimeGregorian(new Date());
  c.offset = 0;
  const t = Date.parse("2024-02-29T12:00Z");
  c.update("UTC", t);
  assert.equal(c.currentYearsTotalDays, 366);
  assert.equal(c.currentDaysIntoYear, 60);
  assert.equal(c.currentYearsDaysPerMonth[1], 29);
  c.update("Pacific/Auckland", t);
  assert.equal(c.currentDaysIntoYear, 61);
  assert.equal(+c.currentDate, t);
});

test("daylight graduations stay tied to local hours for every orientation", () => {
  const app = load();
  const shared = new app.DrawShared();
  for (const rotation of [0, 180, -71, 109]) {
    const ticks = [];
    const context = {
      save() {}, restore() {},
      rotate(angle) { this.angle = angle; },
      fillRect() { ticks.push({angle: this.angle, color: this.fillStyle}); }
    };
    app.drawHourMarks(context, shared, minute => rotation + minute / 4, 576, {rise:.25, set:.75}, false);
    assert.equal(ticks.length, 96);
    assert.equal(ticks[38].color, "#fff5db");
    assert.equal(ticks.filter(t => t.color === "#f9fafb").length, 12);
    assert.equal(ticks[24].angle, rotation + 90);
    assert.equal(ticks[24].color, "#f9fafb");
    assert.equal(ticks[72].color, "#becce0");
  }
});

const hour = 3600000;
const dataAt = now => Array.from({length: 24}, (_, i) => ({
  time: new Date(now + (i-2) * 6 * hour).toISOString().replace("Z", "+00:00"),
  type: i % 2 ? "high" : "low", height: i % 2 ? 3 : 1
}));

test("tides interpolate continuously through extrema and mark estimates outside coverage", () => {
  const {TideSeries} = load();
  const now = Date.parse("2026-12-20T00:00Z");
  const series = new TideSeries(dataAt(now));
  assert.equal(series.height(now), 1);
  assert.ok(Math.abs(series.height(now + 3 * hour) - 2) < 1e-8);
  assert.equal(series.height(now + 6 * hour), 3);
  assert.equal(series.event(series.next(now)).time, now + 6 * hour);
  assert.equal(series.estimated(series.last.time), false);
  for (const t of [series.first.time - 1, series.last.time + 1]) {
    assert.ok(series.estimated(t));
    assert.ok(Number.isFinite(series.height(t)));
  }
  assert.equal(series.covers(now + 400 * 24 * hour), false);
  assert.throws(() => new TideSeries([]));
});

test("cached forecasts expire by age and location, with padded UTC request dates", async () => {
  const app = load();
  const now = Date.parse("2026-12-20T00:00Z");
  let calls = 0;
  app.fetch = async url => {
    calls++;
    const query = new URL(url).searchParams;
    assert.match(query.get("start"), /^2026-12-\d\d$/);
    return {ok:true, json:async () => ({data:dataAt(now)})};
  };
  const update = (wrapper, lon = 174, time = now) => wrapper.updateTides(-36, lon, "fixture", time);
  await update(new app.StormglassWrapper());
  const tides = new app.StormglassWrapper();
  await update(tides);
  assert.ok(tides.result);
  assert.equal(calls, 1);
  await update(tides, 175);
  assert.equal(calls, 2);
  await update(tides, 175, now + 24 * hour);
  assert.equal(calls, 3);
  await tides.updateTides(-36, 175, "", now);
  assert.equal(tides.result, null);
});

test("failed requests back off and a corrected key can retry immediately", async () => {
  const app = load();
  const tide = new app.StormglassWrapper();
  const now = Date.now();
  let calls = 0;
  app.fetch = async () => { calls++; return {ok:false,status:401}; };
  await tide.updateTides(0, 0, "bad", now);
  await tide.updateTides(0, 0, "bad", now + 1000);
  assert.equal(calls, 1);
  assert.match(tide.status, /key/);
  app.fetch = async () => ({ok:true,json:async () => ({data:dataAt(now)})});
  await tide.updateTides(0, 0, "corrected", now);
  assert.ok(tide.result);
});

test("minimal marks keep nearby hours across midnight and all solar and current quarters", () => {
  const {visibleHourMark} = load();
  const visible = (q, minimal = true) => {
    const d = Math.abs(q / 4 - .25);
    return visibleHourMark(q, 0, Math.min(d, 24 - d), [6, 17].includes(Math.floor(q / 4)), minimal);
  };
  const all = Array.from({length: 96}, (_, i) => i);
  assert.deepEqual(all.filter(q => visible(q)), [0,1,2,3,4,8,24,25,26,27,68,69,70,71,88,92]);
  assert.ok(all.every(q => visible(q, false)));
});

test("month shortcuts clamp the date and keep Auckland local time across DST", () => {
  const {shiftMonth} = load();
  const shift = (iso, direction) => new Date(shiftMonth(Date.parse(iso), direction, "Pacific/Auckland")).toISOString();
  assert.equal(shift("2028-01-31T10:00:00+13:00", 1), "2028-02-28T21:00:00.000Z");
  assert.equal(shift("2026-04-15T10:00:00+12:00", -1), "2026-03-14T21:00:00.000Z");
});

test("dial cache preserves fractional centres and invalidates on date, size or motion", () => {
  const ctx = load();
  const transforms = [], copies = [];
  const bitmap = {resetTransform() {}, clearRect() {}, setTransform(...args) { transforms.push(args); }};
  ctx.document = {createElement: () => ({getContext: () => bitmap})};
  const layer = new ctx.DialLayer();
  let scale = 2;
  const screen = {
    getTransform: () => ({a: scale, e: 100.5, f: 200.25}),
    save() {}, restore() {}, resetTransform() {},
    drawImage(image, left, top) { copies.push([left, top]); }
  };
  let paints = 0;
  const render = key => layer.draw(screen, 0, 0, 100, key, () => paints++);
  render("today");
  render("today");
  assert.equal(paints, 1);
  assert.equal(copies[0][0] + transforms[0][4], 100.5);
  assert.equal(copies[0][1] + transforms[0][5], 200.25);
  render("tomorrow");
  scale = 3;
  render("tomorrow");
  render(null);
  assert.equal(paints, 4);
  assert.equal(copies.length, 4);
});
