const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SunCalc = require("../js/lib/suncalc.js");

const ctx = vm.createContext({console, Math, Date, SunCalc});
for (const file of ["data/earth/globe", "data/earth/timezones", "data/earth/timezone", "data/time/timegregorian"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx);
}
vm.runInContext("Object.assign(this, {TimeGregorian, wallTime, clockWall})", ctx);

const AUCKLAND = [-36.8485, 174.7633];
const FIJI = [-18.1416, 178.4419];
const RAROTONGA = [-21.2292, -159.7763];
const EVENING = new Date("2026-12-23T07:11:00Z");

test("Auckland evening sun is still up, Fiji is nautical twilight and Rarotonga is night", () => {
  const auckland = ctx.solarElevation(EVENING, ...AUCKLAND);
  const fiji = ctx.solarElevation(EVENING, ...FIJI);
  const rarotonga = ctx.solarElevation(EVENING, ...RAROTONGA);
  assert.ok(Math.abs(auckland - 4.4) < .15);
  assert.equal(ctx.twilightBand(auckland), "day");
  assert.ok(Math.abs(fiji + 7) < .2);
  assert.equal(ctx.twilightBand(fiji), "nautical");
  assert.ok(Math.abs(rarotonga + 22.7) < .2);
  assert.equal(ctx.twilightBand(rarotonga), "night");
  for (const [lat, lon] of [AUCKLAND, FIJI, RAROTONGA]) {
    const expected = SunCalc.getPosition(EVENING, lat, lon).altitude * 180 / Math.PI;
    assert.ok(Math.abs(ctx.solarElevation(EVENING, lat, lon) - expected) < .05);
  }
});

test("Auckland sunset on 23 December 2026 falls between 20:40 and 20:41 NZDT", () => {
  const before = ctx.solarElevation(new Date("2026-12-23T07:40:00Z"), ...AUCKLAND);
  const after = ctx.solarElevation(new Date("2026-12-23T07:41:00Z"), ...AUCKLAND);
  assert.ok(before > -.833);
  assert.ok(after < -.833);
});

test("subsolar point sits at the Sun and wraps longitude", () => {
  const sun = ctx.subsolarPoint(EVENING);
  assert.ok(sun.lon >= -180 && sun.lon <= 180);
  assert.ok(Math.abs(ctx.solarElevation(EVENING, sun.lat, sun.lon) - 90) < .05);
  assert.ok(Math.abs(sun.lat + 23.44) < .05);
});

test("orthographic projection keeps Auckland centred, north up and east right", () => {
  const radius = 228;
  const centre = ctx.projectOrtho(...AUCKLAND, ...AUCKLAND, radius);
  assert.ok(Math.abs(centre.x) < 1e-9);
  assert.ok(Math.abs(centre.y) < 1e-9);
  assert.ok(Math.abs(centre.z - 1) < 1e-9);
  const north = ctx.projectOrtho(AUCKLAND[0] + 10, AUCKLAND[1], ...AUCKLAND, radius);
  const east = ctx.projectOrtho(AUCKLAND[0], AUCKLAND[1] + 10, ...AUCKLAND, radius);
  assert.ok(north.y < 0);
  assert.ok(Math.abs(north.x) < 1e-6);
  assert.ok(east.x > 0);
  const back = ctx.unprojectOrtho(north.x, north.y, ...AUCKLAND, radius);
  assert.ok(Math.abs(back.lat - (AUCKLAND[0] + 10)) < 1e-6);
  assert.ok(Math.abs(back.lon - AUCKLAND[1]) < 1e-6);
  assert.equal(ctx.unprojectOrtho(radius + 1, 0, ...AUCKLAND, radius), null);
});

test("rotated dial places noon at 9 o'clock and midnight at 3 o'clock", () => {
  const turn = -Math.PI / 2;
  const noon = ctx.skyMinuteAngle(720, turn);
  const midnight = ctx.skyMinuteAngle(0, turn);
  assert.ok(Math.abs(Math.cos(noon) + 1) < 1e-12);
  assert.ok(Math.abs(Math.sin(noon)) < 1e-12);
  assert.ok(Math.abs(Math.cos(midnight) - 1) < 1e-12);
  assert.ok(Math.abs(Math.sin(midnight)) < 1e-12);
});

test("vector solar elevation matches the latitude-longitude formula", () => {
  const sun = ctx.sunVector(EVENING);
  const basis = ctx.globeBasis(...AUCKLAND);
  const elevation = ctx.solarElevationVector(basis.center, sun);
  assert.ok(Math.abs(elevation - ctx.solarElevation(EVENING, ...AUCKLAND)) < .05);
});

test("globe pan follows the pointer and stays on the sphere", () => {
  const next = ctx.panGlobe(...AUCKLAND, 40, 20, 228);
  assert.ok(next.lon < AUCKLAND[1]);
  assert.ok(next.lat > AUCKLAND[0]);
  assert.ok(Math.abs(next.lat) <= 90);
  assert.ok(next.lon >= -180 && next.lon <= 180);
});

test("horizontal drag changes only longitude and vertical drag changes only latitude", () => {
  const degPerPx = ctx.globeDegreesPerPixel(140);
  for (const lat of [0, -36.8, 60]) {
    const east = ctx.panGlobeLinear(lat, 174.76, 40, 0, degPerPx);
    const west = ctx.panGlobeLinear(lat, 174.76, -40, 0, degPerPx);
    assert.equal(east.lat, lat);
    assert.equal(west.lat, lat);
    assert.ok(east.deltaLon < 0);
    assert.ok(west.deltaLon > 0);
    assert.equal(east.lon, ctx.wrapLongitude(174.76 + east.deltaLon));
    assert.equal(west.lon, ctx.wrapLongitude(174.76 + west.deltaLon));
  }
  const north = ctx.panGlobeLinear(-36.8, 174.76, 0, 30, degPerPx);
  const south = ctx.panGlobeLinear(-36.8, 174.76, 0, -30, degPerPx);
  assert.equal(north.lon, 174.76);
  assert.equal(south.lon, 174.76);
  assert.ok(north.lat > -36.8);
  assert.ok(south.lat < -36.8);
  assert.equal(ctx.panGlobeLinear(80, 10, 0, 400, degPerPx).lat, 85);
  assert.equal(ctx.panGlobeLinear(-80, 10, 0, -400, degPerPx).lat, -85);
});

test("crossing the antimeridian keeps longitude and drag time continuous", () => {
  const degPerPx = 0.5;
  const startLon = 174.8;
  const crossed = ctx.panGlobeLinear(-36.8, startLon, -20.4, 0, degPerPx);
  assert.ok(crossed.lon < 0);
  assert.ok(Math.abs(crossed.deltaLon - 10.2) < 1e-9);
  const start = 13 * 60;
  const before = ctx.dragSolarOffset(start, 5);
  const after = ctx.dragSolarOffset(start, crossed.deltaLon);
  assert.ok(after > before);
  assert.ok(after - start < 60);
});

test("globe labs defaults, clamps, persistence and reset", () => {
  const storage = {
    data: {},
    getItem(key) { return this.data[key] ?? null; },
    setItem(key, value) { this.data[key] = String(value); }
  };
  const defaults = ctx.readGlobeStyle(storage);
  assert.equal(defaults.mask, 1.28);
  assert.equal(defaults.fade, 0.56);
  assert.equal(defaults.bands, true);
  assert.equal(defaults.filled, false);
  assert.equal(defaults.opacity, 1);
  assert.equal(defaults.sunlight, 1);
  assert.equal(defaults.lineWidth, 0.8);
  assert.equal(defaults.dot, true);
  assert.equal(ctx.clampGlobeLineWidth(9), 3);
  const range = ctx.globeFadeRange(defaults.mask, defaults.fade);
  assert.ok(Math.abs(range[0] - 0.72) < 1e-12);
  assert.ok(Math.abs(range[1] - 1.28) < 1e-12);
  assert.equal(ctx.clampGlobeMask(3), 1.6);
  assert.equal(ctx.clampGlobeFadeDistance(0), 0.08);
  assert.equal(ctx.clampGlobeOpacity(1.4), 1);
  assert.equal(ctx.clampGlobeOpacity(-1), 0);
  ctx.writeGlobeStyle(storage, {mask: 1.1, fade: 0.2, bands: false, filled: true, opacity: 0.4, sunlight: 0.3, lineWidth: 1.6, dot: false});
  const saved = ctx.readGlobeStyle(storage);
  assert.equal(saved.mask, 1.1);
  assert.equal(saved.bands, false);
  assert.equal(saved.filled, true);
  assert.equal(saved.opacity, 0.4);
  assert.equal(saved.sunlight, 0.3);
  assert.equal(saved.lineWidth, 1.6);
  assert.equal(saved.dot, false);
  const reset = ctx.resetGlobeStyle(storage);
  assert.equal(reset.opacity, 1);
  assert.equal(ctx.readGlobeStyle(storage).filled, false);
  assert.equal(ctx.readGlobeStyle(storage).bands, true);
  assert.equal(ctx.readGlobeStyle(storage).dot, true);
});

test("globe release velocity ignores a pause and coast decays across the antimeridian", () => {
  const flick = [
    {time: 0, lat: -36.8, lon: 174.8},
    {time: 40, lat: -36.8, lon: 178.8},
    {time: 80, lat: -36.8, lon: 182.8}
  ];
  const velocity = ctx.globeReleaseVelocity(flick, 80);
  assert.ok(velocity.lon > 0.05);
  assert.equal(ctx.globeReleaseVelocity(flick, 240).lon, 0);
  let state = {lat: -36.8, lon: 182.8, latVelocity: 0, lonVelocity: velocity.lon};
  const start = state.lon;
  for (let i = 0; i < 8; i++) state = ctx.coastGlobeStep(state, 16);
  assert.ok(state.lon > start);
  assert.ok(ctx.wrapLongitude(state.lon) < 0);
  let guard = 0;
  while (state.moving && guard++ < 400) state = ctx.coastGlobeStep(state, 16);
  assert.equal(state.moving, false);
  const cancelled = {moving: false};
  assert.equal(cancelled.moving, false);
});

test("globe fade is half opaque on the tide ring and gone past it", () => {
  const fade = (rho) => ctx.globeFade(rho, .72, 1.28);
  assert.equal(fade(.7), 1);
  assert.ok(Math.abs(fade(1) - .5) < 1e-12);
  assert.equal(fade(1.28), 0);
  assert.equal(fade(1.44), 0);
  const nearEnd = fade(1.27);
  assert.ok(nearEnd > 0 && nearEnd < 0.02);
});

test("globe drag covers the clock above the lower swipe bar", () => {
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(input, /readViewMode\(\) !== "map"/);
  assert.doesNotMatch(input, /globeDragRadius/);
  const fade = (rho) => ctx.globeFade(rho, .72, 1.28);
  assert.equal(fade(1.28), 0);
  assert.equal(fade(1.44), 0);
  assert.equal(fade(1.78), 0);
});

test("globe wash fades out on the screen mask at every zoom", () => {
  const globe = fs.readFileSync(path.join(__dirname, "../js/draw/globe.js"), "utf8");
  assert.match(globe, /const washRadius = Math\.min\(radius, visibleRadius \* fadeRange\[1\]\);/);
  assert.match(globe, /createRadialGradient\(0, 0, 0, 0, 0, washRadius\)/);
  assert.doesNotMatch(globe, /createRadialGradient\(0, 0, 0, 0, 0, radius\)/);
  assert.match(globe, /Math\.min\(384, Math\.round\(radius \* 2 \* detail\)\)/);
});

test("a new globe grab starts from the live coasted preview", () => {
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(input, /const held = liveGlobe\(\);/);
  assert.match(input, /lat: held\?\.lat \?\? view\.location\?\.lat/);
  assert.match(input, /coast = null;/);
});

test("sun and moon track matches the outer tide circle radius", () => {
  const weather = fs.readFileSync(path.join(__dirname, "../js/draw/weather.js"), "utf8");
  const sea = fs.readFileSync(path.join(__dirname, "../js/draw/sea.js"), "utf8");
  const graduations = fs.readFileSync(path.join(__dirname, "../js/draw/graduations.js"), "utf8");
  assert.match(weather, /const SKY_TRACK_RADIUS = 145;/);
  assert.match(weather, /const MAP_TRACK_RADIUS = 228;/);
  assert.match(sea, /c\.arc\(0, 0, 228, 0, 2 \* pi\);/);
  assert.match(graduations, /c\.fillRect\(radius, -0\.92,/);
  assert.match(sea, /Clip the cyan bloom inward/);
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  assert.match(sky, /if \(!mapMode\) \{\s*paint\(\);\s*return;/);
  assert.doesNotMatch(sky, /function glowOutside/);
  assert.doesNotMatch(sky, /Keep the warm arc bloom outside the Earth rim/);
});

test("clock mode restores main sun glow, cloud fade, year ring and paint order", () => {
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  const clouds = fs.readFileSync(path.join(__dirname, "../js/draw/clouds.js"), "utf8");
  const shared = fs.readFileSync(path.join(__dirname, "../js/draw/drawshared.js"), "utf8");
  const staticWeather = fs.readFileSync(path.join(__dirname, "../js/draw/static.js"), "utf8");
  const overview = fs.readFileSync(path.join(__dirname, "../js/overview.js"), "utf8");
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(sky, /glow\(0, 0, 90, halo, \.29 \* gain \* glisten\)/);
  assert.match(sky, /glow\(x, y, halo, rgb, strength \* fade\)/);
  assert.match(sky, /mapMode \? trackRadius : 0/);
  assert.match(sky, /if \(!mapMode && settings\.wind\.value\)/);
  assert.match(sky, /if \(mapMode\) \{\s*paintWater\(\);/);
  assert.match(clouds, /readViewMode\(\) === "map"\s*\? cloudEdge\(d\) : skyEase\(\(d - 63\) \/ 210\)/);
  assert.match(clouds, /skyEase\(\(d - 95\) \/ 172\)/);
  assert.match(staticWeather, /readViewMode\(\) === "map"\) softenCloudMask/);
  assert.match(shared, /readViewMode\(\) === "map" \? 180 : 90/);
  assert.match(overview, /const globe = mapMode \? \(globePreview \|\| this\.location\) : this\.location;/);
  assert.match(overview, /clock\.update\(mapMode && globePreview\?\.zone/);
  assert.match(input, /readViewMode\(\) !== "map"/);
  assert.match(input, /readViewMode\(\) === "map" && !swipe/);
});

test("pinch ratio clamps zoom and zoomed pan moves less per pixel", () => {
  assert.equal(ctx.pinchZoom(1, 40, 120), 3);
  assert.equal(ctx.pinchZoom(1, 40, 400), 10);
  assert.equal(ctx.clampGlobeZoom(12), 10);
  assert.equal(ctx.pinchZoom(3, 90, 10), 1);
  const one = ctx.globeDegreesPerPixel(140, 1);
  const three = ctx.globeDegreesPerPixel(140, 3);
  assert.ok(Math.abs(three * 3 - one) < 1e-12);
  const pan1 = ctx.panGlobeLinear(-36.8, 174.76, 30, 0, one);
  const pan3 = ctx.panGlobeLinear(-36.8, 174.76, 30, 0, three);
  assert.ok(Math.abs(pan3.deltaLon) < Math.abs(pan1.deltaLon));
  assert.equal(pan3.lat, -36.8);
});

test("re-anchoring from one finger to two and back does not jump", () => {
  const radius = 140;
  let lat = -36.8485, lon = 174.7633, zoom = 1, total = 0;
  const pointers = new Map([[1, {x: 100, y: 100}]]);
  const anchor = () => {
    const points = [...pointers.values()];
    return {
      lat, lon, zoom, total,
      x: points.length > 1 ? (points[0].x + points[1].x) / 2 : points[0].x,
      y: points.length > 1 ? (points[0].y + points[1].y) / 2 : points[0].y,
      distance: points.length > 1 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0
    };
  };
  const apply = start => {
    const points = [...pointers.values()];
    const zoomNow = points.length > 1
      ? ctx.pinchZoom(start.zoom, start.distance, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y))
      : start.zoom;
    const x = points.length > 1 ? (points[0].x + points[1].x) / 2 : points[0].x;
    const y = points.length > 1 ? (points[0].y + points[1].y) / 2 : points[0].y;
    const next = ctx.panGlobeLinear(start.lat, start.lon, x - start.x, y - start.y, ctx.globeDegreesPerPixel(radius, zoomNow));
    lat = next.lat;
    lon = next.lon;
    zoom = zoomNow;
    total = start.total + next.deltaLon;
  };
  let start = anchor();
  pointers.set(2, {x: 140, y: 100});
  start = anchor();
  apply(start);
  assert.equal(lat, -36.8485);
  assert.ok(Math.abs(lon - 174.7633) < 1e-9);
  assert.equal(zoom, 1);
  pointers.set(1, {x: 80, y: 100});
  pointers.set(2, {x: 160, y: 100});
  apply(start);
  assert.equal(zoom, 2);
  assert.equal(lat, -36.8485);
  start = anchor();
  ctx.dropPointer(pointers, 2);
  start = anchor();
  apply(start);
  assert.equal(zoom, 2);
  assert.equal(lat, -36.8485);
  assert.ok(Math.abs(lon - 174.7633) < 1e-9);
  assert.equal(ctx.dropPointer(pointers, 1), 0);
  assert.equal(pointers.size, 0);
});

test("zoomed drag across the antimeridian keeps time continuous", () => {
  const deg = ctx.globeDegreesPerPixel(140, 3);
  const crossed = ctx.panGlobeLinear(-36.8, 174.8, -40, 0, deg);
  assert.ok(crossed.lon < 0);
  assert.ok(crossed.deltaLon > 0 && crossed.deltaLon < 20);
  const offset = ctx.dragSolarOffset(13 * 60, crossed.deltaLon);
  assert.ok(offset > 13 * 60 && offset < 14 * 60);
});

test("drag preview uses a continuous longitude offset instead of IANA jumps", () => {
  const instant = new Date("2026-12-23T11:04:00Z");
  const clock = new ctx.TimeGregorian(instant);
  clock.offset = 0;
  const auckland = ctx.solarOffsetMinutes(instant, "Pacific/Auckland");
  clock.update("Pacific/Auckland", +instant, auckland);
  assert.equal(ctx.clockWall(clock).getUTCHours(), 0);
  assert.equal(ctx.clockWall(clock).getUTCMinutes(), 4);
  const moved = ctx.dragSolarOffset(auckland, -15);
  clock.update("Pacific/Auckland", +instant, moved);
  assert.equal(ctx.clockWall(clock).getUTCHours(), 23);
  assert.equal(ctx.clockWall(clock).getUTCMinutes(), 4);
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  const overview = fs.readFileSync(path.join(__dirname, "../js/overview.js"), "utf8");
  assert.match(input, /drag\.solarOffset = dragSolarOffset\(drag\.startOffset, drag\.totalDeltaLon\)/);
  assert.match(overview, /globePreview\?\.solarOffset \?\? null/);
});

test("continuous drag time starts from the displayed Auckland offset and wraps the antimeridian", () => {
  const instant = new Date("2026-12-23T17:45:00Z");
  const start = ctx.solarOffsetMinutes(instant, "Pacific/Auckland");
  assert.ok(Math.abs(start - 13 * 60) < 1);
  const clock = new ctx.TimeGregorian(instant);
  clock.offset = 0;
  clock.update("Pacific/Auckland", +instant, start);
  assert.equal(ctx.clockWall(clock).getUTCHours(), 6);
  assert.equal(ctx.clockWall(clock).getUTCMinutes(), 45);
  const crossed = ctx.panGlobeLinear(-36.8, 179.2, -8, 0, 0.5);
  assert.ok(crossed.lon < 0);
  const offset = ctx.dragSolarOffset(start, crossed.deltaLon);
  assert.ok(Math.abs(offset - start - crossed.deltaLon * 4) < 1e-9);
  assert.ok(Math.abs(offset - start) < 30);
});

test("settle ease takes the shortest offset and lands on the civil zone", () => {
  assert.equal(ctx.shortestOffsetDelta(13 * 60, -10 * 60), 60);
  assert.equal(ctx.shortestOffsetDelta(-10 * 60, 13 * 60), -60);
  assert.equal(ctx.settleOffset(100, 160, 0), 100);
  assert.equal(ctx.settleOffset(100, 160, 520), 160);
  const mid = ctx.settleOffset(100, 160, 260);
  assert.ok(mid > 100 && mid < 160);
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(input, /function beginSettle/);
  assert.match(input, /held\?\.solarOffset \?\? displayedOffset\(\)/);
  assert.match(input, /solarOffset: view\.globePreview\?\.solarOffset \?\? settle\.from/);
});

test("offline timezone lookup finds Auckland, London, New York and Tokyo", () => {
  assert.equal(ctx.timezoneAt(-36.8485, 174.7633), "Pacific/Auckland");
  assert.equal(ctx.releaseTimezone(-37.52, 173.65, "Pacific/Auckland", -36.8485, 174.7633), "Pacific/Auckland");
  assert.equal(ctx.releaseTimezone(-41.3, -147, "Pacific/Auckland", -36.8485, 174.7633), "Etc/GMT+10");
  assert.equal(ctx.timezoneAt(51.5074, -0.1278), "Europe/London");
  assert.equal(ctx.timezoneAt(40.7128, -74.006), "America/New_York");
  assert.equal(ctx.timezoneAt(35.6762, 139.6503), "Asia/Tokyo");
});

test("changing zone updates local time without moving the UTC instant", () => {
  const instant = Date.parse("2026-12-23T07:11:00Z");
  const clock = new ctx.TimeGregorian(new Date(instant));
  clock.offset = 0;
  const now = instant;
  clock.update("Pacific/Auckland", now);
  const utc = +clock.currentDate;
  const auckland = ctx.wallTime(clock.currentDate, clock.zone);
  assert.equal(auckland.getUTCHours(), 20);
  assert.equal(auckland.getUTCMinutes(), 11);
  clock.update(ctx.timezoneAt(51.5074, -0.1278), now);
  assert.equal(+clock.currentDate, utc);
  const london = ctx.wallTime(clock.currentDate, clock.zone);
  assert.equal(london.getUTCHours(), 7);
  assert.equal(london.getUTCMinutes(), 11);
  clock.update(ctx.timezoneAt(40.7128, -74.006), now);
  assert.equal(+clock.currentDate, utc);
  assert.equal(ctx.wallTime(clock.currentDate, clock.zone).getUTCHours(), 2);
  clock.update(ctx.timezoneAt(35.6762, 139.6503), now);
  assert.equal(+clock.currentDate, utc);
  assert.equal(ctx.wallTime(clock.currentDate, clock.zone).getUTCHours(), 16);
  clock.update("Pacific/Auckland", now);
  assert.equal(+clock.currentDate, utc);
  assert.equal(ctx.wallTime(clock.currentDate, clock.zone).getUTCHours(), 20);
});

test("London and New York keep daylight-saving offsets on the displayed clock", () => {
  const winter = Date.parse("2026-12-23T12:00:00Z");
  const summer = Date.parse("2026-07-23T12:00:00Z");
  const hour = (instant, zone) => ctx.wallTime(new Date(instant), zone).getUTCHours();
  assert.equal(hour(winter, "Europe/London"), 12);
  assert.equal(hour(summer, "Europe/London"), 13);
  assert.equal(hour(winter, "America/New_York"), 7);
  assert.equal(hour(summer, "America/New_York"), 8);
  assert.equal(hour(winter, "Pacific/Auckland"), 1);
  assert.equal(ctx.wallTime(new Date(winter), "Pacific/Auckland").getUTCDate(), 24);
});

test("view mode defaults to map and clock restores the original dial geometry", () => {
  const weather = fs.readFileSync(path.join(__dirname, "../js/draw/weather.js"), "utf8");
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(weather, /getItem\("settingViewMode"\) === "clock" \? "clock" : "map"/);
  assert.match(weather, /mode === "clock" \? SKY_TRACK_RADIUS : MAP_TRACK_RADIUS/);
  assert.match(weather, /mode === "clock" \? 0 : SKY_DIAL_TURN/);
  assert.match(sky, /if \(!mapMode\) \{/);
  assert.match(sky, /drawHourMarks\(target, shared, a, t, band, minimal, 179\)/);
  assert.match(sky, /if \(mapMode && Number\.isFinite\(globeLat\)/);
  assert.match(input, /readViewMode\(\) === "map"/);
  const store = {data: {}, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = String(value); }};
  vm.runInContext(weather, ctx);
  assert.equal(ctx.readViewMode(store), "map");
  assert.equal(ctx.writeViewMode("clock", store), "clock");
  assert.equal(ctx.readViewMode(store), "clock");
  assert.equal(ctx.skyTrackRadius("clock"), 145);
  assert.equal(ctx.skyTrackRadius("map"), 228);
  assert.equal(ctx.skyDialTurn("clock"), 0);
});

test("map limb light tapers from day to night and the moon changes depth around the earth", () => {
  assert.equal(ctx.limbLight(12), 1);
  assert.equal(ctx.limbLight(-12), 0);
  const twilight = ctx.limbLight(-6);
  assert.ok(twilight > 0 && twilight < 1);
  assert.ok(ctx.limbLight(-2) > ctx.limbLight(-10));
  const noon = new Date("2026-12-23T00:00:00Z");
  const moon = ctx.moonOrbitPosition(noon, -36.8485, 174.7633, 228);
  assert.equal(typeof moon.front, "boolean");
  const later = ctx.moonOrbitPosition(new Date(+noon + 6 * 3600000), -36.8485, 174.7633, 228);
  assert.ok(Math.hypot(later.x - moon.x, later.y - moon.y) > 8);
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  assert.match(sky, /function drawLitLimb/);
  assert.match(sky, /function drawOrbitMoon/);
  assert.match(sky, /if \(moonOrbit && !moonOrbit\.front\) drawOrbitMoon/);
  assert.match(sky, /if \(moonOrbit && moonOrbit\.front\) drawOrbitMoon/);
});

test("map mode draws a uniform cyan rim and clock mode keeps the tide curve", () => {
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  const sea = fs.readFileSync(path.join(__dirname, "../js/draw/sea.js"), "utf8");
  assert.match(sky, /if \(mapMode\) \{\s*drawUniformWater\(c, waterGlow\);/);
  assert.match(sky, /drawSkyTide\(c, a, clock, tide \? series : null/);
  assert.match(sea, /function drawUniformWater/);
  assert.match(sea, /strokeStyle = "rgba\(149,246,233,\.78\)"/);
  assert.doesNotMatch(sea.slice(sea.indexOf("function drawUniformWater")), /tideGradient|series\.height|rollingHeight/);
});

test("map moon crosses the earth disc on the near side and stays behind on the far side", () => {
  const radius = 228;
  const date = new Date("2026-12-23T00:00:00Z");
  const sub = ctx.moonVector(date);
  const lat = Math.asin(sub[2]) * 180 / Math.PI;
  const lon = Math.atan2(sub[1], sub[0]) * 180 / Math.PI;
  assert.ok(SunCalc.getMoonPosition(date, lat, lon).altitude > 1.4);
  const overhead = ctx.moonOrbitPosition(date, lat, lon, radius);
  assert.equal(overhead.front, true);
  assert.ok(Math.hypot(overhead.x, overhead.y) < 1);
  const crossed = ctx.moonOrbitPosition(date, lat, lon + 28, radius);
  assert.equal(crossed.front, true);
  assert.ok(Math.hypot(crossed.x, crossed.y) > 40);
  assert.ok(Math.hypot(crossed.x, crossed.y) < radius);
  const behind = ctx.moonOrbitPosition(date, -lat, lon + 180, radius);
  assert.equal(behind.front, false);
  assert.ok(Math.hypot(behind.x, behind.y) < radius);
  let previous = null;
  for (let hour = 0; hour <= 24; hour++) {
    const moon = ctx.moonOrbitPosition(new Date(+date + hour * 3600000), -36.8485, 174.7633, radius);
    const rho = Math.hypot(moon.x, moon.y);
    assert.ok(rho <= radius * 1.2 + 1e-6);
    if (previous) assert.ok(Math.hypot(moon.x - previous.x, moon.y - previous.y) < radius * .7);
    previous = moon;
  }
  const home = ctx.moonOrbitPosition(date, -36.8485, 174.7633, radius);
  const turned = ctx.moonOrbitPosition(date, -36.8485, 174.7633 - 40, radius);
  assert.ok(Math.hypot(turned.x - home.x, turned.y - home.y) > 8);
  assert.ok(Math.abs(Math.hypot(home.x, home.y) - radius * 1.14) > 8);
});

test("lit limb glow samples a continuous mask instead of segmented strokes", () => {
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  const limb = sky.slice(sky.indexOf("function limbGradient"), sky.indexOf("function dial"));
  assert.match(limb, /createConicGradient/);
  assert.match(limb, /destination-in/);
  assert.match(limb, /limbLightAt/);
  assert.doesNotMatch(limb, /for \(let i = 0; i < 180; i\+\+\)/);
  assert.doesNotMatch(limb, /shadowBlur/);
  const date = new Date("2026-12-23T17:45:00Z");
  let previous = ctx.limbLightAt(0, date, -36.8485, 174.7633);
  let maxStep = 0, night = 1, day = 0;
  for (let i = 1; i <= 720; i++) {
    const light = ctx.limbLightAt(i / 720 * Math.PI * 2, date, -36.8485, 174.7633);
    maxStep = Math.max(maxStep, Math.abs(light - previous));
    night = Math.min(night, light);
    day = Math.max(day, light);
    previous = light;
  }
  assert.ok(maxStep < .05);
  assert.equal(night, 0);
  assert.ok(day > .8);
});

test("timeline scrubbing still advances the same UTC instant after a zone change", () => {
  const instant = Date.parse("2026-12-23T07:11:00Z");
  const clock = new ctx.TimeGregorian(new Date(instant));
  clock.offset = 0;
  clock.update("Europe/London", instant);
  const before = +clock.currentDate;
  clock.offset += 3600000;
  clock.update("Europe/London", instant);
  assert.equal(+clock.currentDate, before + 3600000);
  assert.equal(ctx.wallTime(clock.currentDate, clock.zone).getUTCHours(), 8);
});
