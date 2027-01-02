const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SunCalc = require("../js/lib/suncalc.js");
const Astronomy = require("../js/lib/astronomy.browser.min.js");

const ctx = vm.createContext({console, Math, Date, SunCalc, Astronomy});
for (const file of ["data/earth/globe", "data/earth/timezones", "data/earth/timezone", "data/time/timegregorian", "draw/sky"]) {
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

test("Map leaves UV available for the readout without tinting the sky or clouds", () => {
  const scene = {uv: 11, t: 720, band: {rise: .25, set: .75}};
  assert.equal(ctx.skyUV(scene, "map"), null);
  assert.equal(scene.uv, 11);
  assert.equal(ctx.skyUV(scene, "clock"), 11);
  scene.example = true;
  assert.equal(ctx.skyUV(scene, "map"), null);
  assert.equal(ctx.skyUV(scene, "clock"), 9);
});

test("Map sky follows the globe through sunset, the date line and polar twilight", () => {
  const sun = ctx.subsolarPoint(EVENING);
  const samples = Array.from({length: 121}, (_, i) => {
    const lon = ctx.wrapLongitude(sun.lon + 60 + i / 2);
    return ctx.mapSunlight(EVENING, 0, lon, i * 2);
  });
  assert.ok(samples[0].day && !samples.at(-1).day);
  for (let i = 1; i < samples.length; i++) {
    const step = samples[i - 1].distance - samples[i].distance;
    assert.ok(step > 0 && step <= 2.001);
  }
  const west = ctx.mapSunlight(EVENING, 35, 179.999, 1439.996);
  const east = ctx.mapSunlight(EVENING, 35, -179.999, .004);
  assert.ok(Math.abs(east.distance - west.distance) < .01);
  const polar = ctx.mapSunlight(EVENING, 68, sun.lon, 720);
  assert.ok(!polar.day && polar.distance > -10);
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

test("crossing the antimeridian preserves the unwrapped distance for city travel", () => {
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

test("globe style defaults, clamps, persistence and reset", () => {
  const storage = {
    data: {},
    getItem(key) { return this.data[key] ?? null; },
    setItem(key, value) { this.data[key] = String(value); }
  };
  const defaults = ctx.readGlobeStyle(storage);
  assert.equal(defaults.bands, true);
  assert.equal(defaults.filled, false);
  assert.equal(defaults.opacity, 1);
  assert.equal(defaults.sunlight, 1);
  assert.equal(defaults.lineWidth, 0.8);
  assert.equal(defaults.dot, true);
  assert.equal(ctx.clampGlobeLineWidth(9), 3);
  assert.equal(ctx.clampGlobeOpacity(1.4), 1);
  assert.equal(ctx.clampGlobeOpacity(-1), 0);
  ctx.writeGlobeStyle(storage, {bands: false, filled: true, opacity: 0.4, sunlight: 0.3, lineWidth: 1.6, dot: false});
  const saved = ctx.readGlobeStyle(storage);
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

test("zoomed map shading and coastlines reach beyond the original globe radius", () => {
  const strokes = [];
  let pixels;
  const layer = {
    setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {},
    moveTo() {}, lineTo(x, y) { strokes.push([x, y, this.globalAlpha]); }, stroke() {},
    createImageData(w, h) { return {width:w, data:new Uint8ClampedArray(w*h*4)}; },
    putImageData(image) { pixels = image; }
  };
  const sandbox = vm.createContext({
    Math, Date, LAND_50M: [[50, 0, 51, 0, 52, 1]],
    document: {createElement: () => ({getContext: () => layer})}
  });
  for (const file of ["data/earth/globe", "draw/globe"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), sandbox);
  const canvas = {canvas:{width:1000,height:1000}, getTransform:()=>({a:1}),
    save() {}, restore() {}, beginPath() {}, arc() {}, clip() {}, drawImage() {},
    stroke() {}, moveTo() {}, lineTo() {}};
  const style = {...sandbox.readGlobeStyle(null), dot:false, opacity:.75};
  new sandbox.DrawGlobe().display(canvas, EVENING, 0, 0, false, 2, style);
  assert.ok(strokes.some(([x, , alpha]) => x > 320 && alpha === .75));
  const alpha = (x, y) => pixels.data[(y * pixels.width + x) * 4 + 3];
  assert.ok(alpha(350, 192) > 0);
  assert.equal(alpha(0, 0), 0);
});

test("globe drag covers the clock above the lower swipe bar", () => {
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(input, /readViewMode\(\) !== "map"/);
  assert.doesNotMatch(input, /globeDragRadius/);
});

test("a new globe grab starts from the live coasted preview", () => {
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(input, /const held = view\.globePreview;/);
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
  assert.match(sky, /mapMode \? earthRadius : 0/);
  assert.match(sky, /const showWind = !mapMode && settings\.wind\.value/);
  assert.match(sky, /if \(showWind\) \{[^}]*wind\(\);/);
  assert.equal(sky.match(/\bwind\(\);/g).length, 1);
  assert.match(sky, /if \(mapMode\) paintWater\(\);/);
  assert.match(clouds, /mapMode\s*\? cloudEdge\(d\) : skyEase\(\(d - 63\) \/ 210\)/);
  assert.match(clouds, /skyEase\(\(d - 95\) \/ 172\)/);
  assert.match(staticWeather, /if \(mapMode\) softenCloudMask/);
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

test("city transitions take the shortest correction across the date line", () => {
  assert.equal(ctx.shortestOffsetDelta(13 * 60, -10 * 60), 60);
  assert.equal(ctx.shortestOffsetDelta(-10 * 60, 13 * 60), -60);
});

test("New Zealand coastal locations follow Auckland through daylight saving", () => {
  const locations = [
    AUCKLAND, [-41.2865, 174.7762], // Wellington
    [-39.96, 173.34], // Offshore between the main islands
    [-41.3, 179], // East of Wellington
    [-40.91, 174.98], // Kāpiti Coast
    [-45.874, 170.504], // Dunedin
    [-46.413, 168.354], // Invercargill
    [-46.6, 166.9], // south-west coast
    [-47.1, 167.9], // Stewart Island
  ];
  for (const [lat, lon] of locations) {
    const zone = ctx.releaseTimezone(lat, lon);
    assert.equal(zone, "Pacific/Auckland", [lat, lon].join(", "));
    assert.equal(ctx.wallTime(new Date("2027-01-02T00:00Z"), zone).getUTCHours(), 13);
    assert.equal(ctx.wallTime(new Date("2027-07-02T00:00Z"), zone).getUTCHours(), 12);
  }
  assert.equal(ctx.timezoneAt(-43.95, -176.56), "Pacific/Chatham");
  assert.equal(ctx.timezoneAt(-47.1, 165), "Etc/GMT-11");
});

test("ocean bands follow the nearest matching coast and keep remote waters on standard time", () => {
  for (const [lat, lon, zone, january, july] of [
    [-42, 167, "Pacific/Auckland", 13, 12], // West of the nautical UTC+12 band
    [-34, 153, "Australia/Sydney", 11, 10],
    [-27, 154, "Australia/Brisbane", 10, 10],
    [40, -72, "America/New_York", -5, -4],
    [45, -126, "America/Los_Angeles", -8, -7],
    [0, -158, "Pacific/Kiritimati", 14, 14],
    [-42, 163, "Etc/GMT-11", 11, 11],
    [40, -40, "Etc/GMT+3", -3, -3],
  ]) {
    assert.equal(ctx.timezoneAt(lat, lon), zone);
    for (const [month, hours] of [[0, january], [6, july]]) {
      const date = new Date(Date.UTC(2027, month, 2));
      assert.equal(+ctx.wallTime(date, zone) - date, hours * 3600000, zone);
    }
  }
});

test("islands and coastal cities keep civil dates and seasonal offsets", () => {
  for (const [lat, lon, expected, january, july] of [
    [21.31, -157.86, "Pacific/Honolulu", -600, -600],
    [23.11, -82.37, "America/Havana", -300, -240],
    [-21.21, -159.78, "Pacific/Rarotonga", -600, -600],
    [-13.83, -171.75, "Pacific/Apia", 780, 780],
    [-21.14, -175.2, "Pacific/Tongatapu", 780, 780],
    [1.87, -157.4, "Pacific/Kiritimati", 840, 840],
    [6.93, 79.86, "Asia/Colombo", 330, 330],
    [-31.55, 159.08, "Australia/Lord_Howe", 660, 630],
    [-31.95, 141.45, "Australia/Broken_Hill", 630, 570],
  ]) {
    const zone = ctx.releaseTimezone(lat, lon);
    assert.equal(zone, expected);
    for (const [month, offset] of [[0, january], [6, july]]) {
      const date = new Date(Date.UTC(2027, month, 2));
      assert.equal(+ctx.wallTime(date, zone) - date, offset * 60000, zone);
    }
  }
});

test("boundaries distinguish nearby zones, enclaves, overlaps and polar waters", () => {
  assert.equal(ctx.timezoneAt(36.14, -5.35), "Europe/Gibraltar");
  assert.equal(ctx.timezoneAt(36.155, -5.35), "Europe/Madrid");
  assert.equal(ctx.timezoneAt(35.87, -110.6), "America/Phoenix");
  assert.equal(ctx.timezoneAt(35.9, -111.3), "America/Denver");
  assert.equal(ctx.timezoneAt(43.8, 87.58), "Asia/Urumqi");
  assert.equal(ctx.timezoneAt(85, 179.9), "Etc/GMT-12");
  assert.equal(ctx.timezoneAt(85, 180.1), "Etc/GMT+12");
});

test("offline timezone lookup finds Auckland, London, New York and Tokyo", () => {
  assert.equal(ctx.timezoneAt(-36.8485, 174.7633), "Pacific/Auckland");
  assert.equal(ctx.releaseTimezone(-37.52, 173.65), "Pacific/Auckland");
  assert.equal(ctx.releaseTimezone(-41.3, -147), "Etc/GMT+10");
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

test("view mode defaults to Clock and remembers an explicit Map selection", () => {
  const weather = fs.readFileSync(path.join(__dirname, "../js/draw/weather.js"), "utf8");
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  const input = fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8");
  assert.match(weather, /mode === "clock" \? SKY_TRACK_RADIUS : MAP_TRACK_RADIUS/);
  assert.match(weather, /mode === "clock" \? 0 : SKY_DIAL_TURN/);
  assert.match(sky, /if \(!mapMode\) \{/);
  assert.match(sky, /drawHourMarks\(target, shared, a, t, band, true, 179\)/);
  assert.match(sky, /if \(hasGlobe\) \{\s*globe\.display/);
  assert.match(input, /readViewMode\(\) === "map"/);
  const store = {data: {}, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = String(value); }};
  vm.runInContext(weather, ctx);
  assert.equal(ctx.readViewMode(store), "clock");
  assert.equal(ctx.readViewMode({getItem() { throw new Error("blocked"); }}), "clock");
  assert.equal(ctx.readViewMode({getItem: () => "unknown"}), "clock");
  assert.equal(ctx.writeViewMode("map", store), "map");
  assert.equal(ctx.readViewMode(store), "map");
  assert.equal(ctx.writeViewMode("clock", store), "clock");
  assert.equal(ctx.readViewMode(store), "clock");
  assert.equal(ctx.skyTrackRadius("clock"), 145);
  assert.equal(ctx.skyTrackRadius("map"), 228);
  assert.equal(ctx.skyDialTurn("clock"), 0);
});

test("Map lights both spheres from the same Sun and concentrates the glow on the facing rim", () => {
  const date = new Date("2026-12-23T00:00:00Z");
  const point = ctx.subsolarPoint(date);
  const noon = ctx.globeSunlight(date, point.lat, point.lon, 228);
  const midnight = ctx.globeSunlight(date, -point.lat, point.lon + 180, 228);
  assert.ok(noon.fraction > .99999 && midnight.fraction < .00001);
  assert.ok(noon.strength < 1e-10 && midnight.strength < 1e-10);
  for (const sign of [-1, 1]) {
    const sun = ctx.globeSunlight(date, 0, point.lon - sign * 90, 228);
    assert.ok(Math.abs(sun.fraction - .5) < 1e-10);
    assert.ok(sign * sun.x > 0 && sun.y > 0);
    assert.ok(Math.abs(Math.hypot(sun.x, sun.y) - 228) < 1e-9);
    assert.ok(ctx.limbLightAt(sun.angle, sun) > .9999);
    assert.equal(ctx.limbLightAt(sun.angle + Math.PI, sun), 0);
    assert.ok(ctx.limbLightAt(sun.angle + Math.PI / 3, sun) < .02);
  }
});

test("Moon depth cues stay continuous across the near and far sides", () => {
  const date = new Date("2026-12-23T00:00:00Z");
  const [x, y] = ctx.moonVector(date);
  const lon = Math.atan2(y, x) * 180 / Math.PI + 90;
  const front = ctx.moonOrbitPosition(date, 0, lon - .001, 228);
  const back = ctx.moonOrbitPosition(date, 0, lon + .001, 228);
  assert.ok(front.front && !back.front);
  for (const field of ["discRadius", "opacity", "visibility"])
    assert.ok(Math.abs(front[field] - back[field]) < .001, field);
  assert.equal(front.visibility, 1);
  assert.equal(back.visibility, 1);
});

test("map Moon moves around Earth and passes over the tide ring on the near side", () => {
  const noon = new Date("2026-12-23T00:00:00Z");
  const moon = ctx.moonOrbitPosition(noon, -36.8485, 174.7633, 228);
  assert.equal(typeof moon.front, "boolean");
  const later = ctx.moonOrbitPosition(new Date(+noon + 6 * 3600000), -36.8485, 174.7633, 228);
  assert.ok(Math.hypot(later.x - moon.x, later.y - moon.y) > 8);
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  assert.match(sky, /function drawLitLimb/);
  assert.match(sky, /function drawOrbitMoon/);
  assert.match(sky, /if \(moonOrbit && !moonOrbit\.front\) drawOrbitMoon/);
  assert.ok(sky.indexOf("if (moonOrbit && !moonOrbit.front)") < sky.indexOf("if (mapMode) paintWater();"));
  assert.ok(sky.indexOf("if (mapMode) paintWater();") < sky.indexOf("if (moonOrbit && moonOrbit.front)"));
});

test("map mode draws a uniform cyan rim and clock mode keeps the tide curve", () => {
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  const sea = fs.readFileSync(path.join(__dirname, "../js/draw/sea.js"), "utf8");
  assert.match(sky, /const paintWater = \(\) => \{\s*if \(mapMode\) \{\s*if \(settings.waves.value\) drawUniformWater\(c, earthRadius, waterGlow\);\s*return;/);
  assert.match(sky, /drawSkyTide\(c, a, clock, tide \? series : null/);
  assert.match(sea, /function drawUniformWater/);
  assert.match(sea, /strokeStyle = "rgba\(149,246,233,\.78\)"/);
  assert.doesNotMatch(sea.slice(sea.indexOf("function drawUniformWater")), /tideGradient|series\.height|rollingHeight/);
});

test("Map outline, clip and glow follow the zoomed radius until fully offscreen", () => {
  const sea = fs.readFileSync(path.join(__dirname, "../js/draw/sea.js"), "utf8");
  const {drawUniformWater} = vm.runInNewContext(sea + "\n;({drawUniformWater})");
  const radii = [];
  const c = {
    canvas: {width: 1100, height: 2000}, getTransform: () => ({a: 2}),
    save() {}, restore() {}, beginPath() {}, clip() {}, translate() {}, stroke() {},
    arc(x, y, r) { radii.push(r); }
  };
  for (const zoom of [1, 1.5, 2, 10, 1]) {
    radii.length = 0;
    drawUniformWater(c, 228 * zoom, 2);
    assert.deepEqual(radii, zoom === 10 ? [] : Array(3).fill(228 * zoom));
  }
});

test("map Moon aligns with JPL Horizons and keeps its compact orbit", () => {
  // Horizons 301, observer 500@399, apparent RA and Dec. Subtract Greenwich
  // apparent sidereal angle from RA to obtain east longitude at each UTC instant.
  const samples = [
    ["2026-12-01T00:00:00Z", 8.507576, 87.132617],
    ["2026-12-19T12:00:00Z", 13.953529, 113.448972],
    ["2026-12-26T00:00:00Z", 21.461455, 29.904754],
    ["2027-01-01T00:00:00Z", -13.824878, 100.632474]
  ];
  for (const [utc, lat, lon] of samples) {
    const date = new Date(utc);
    const overhead = ctx.moonOrbitPosition(date, lat, lon, 228);
    assert.ok(overhead.front && Math.acos(overhead.z) * 180 / Math.PI < .005, utc);
    const limb = ctx.moonOrbitPosition(date, 0, lon - 90, 228);
    assert.ok(Math.abs(Math.hypot(limb.x, limb.y) - 228 * 1.25) < .001, utc);
    assert.ok(Math.abs(limb.discRadius - 33.2) < .01, utc);
    assert.ok(Math.hypot(limb.x, limb.y) - limb.discRadius > 228);
  }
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
  assert.equal(behind.visibility, 0);
  let previous = null;
  for (let hour = 0; hour <= 24; hour++) {
    const moon = ctx.moonOrbitPosition(new Date(+date + hour * 3600000), -36.8485, 174.7633, radius);
    const rho = Math.hypot(moon.x, moon.y);
    assert.ok(rho <= radius * 1.25 + 1e-6);
    const f = Math.max(0, Math.min(1, .5 + moon.z / .8));
    const previousRadius = (7.4 + 1.8 * f * f * (3 - 2 * f)) * (1 + .12 * moon.z);
    assert.ok(Math.abs(moon.discRadius - 4 * previousRadius) < 1e-9);
    if (previous) assert.ok(Math.hypot(moon.x - previous.x, moon.y - previous.y) < radius * .7);
    previous = moon;
  }
  const home = ctx.moonOrbitPosition(date, -36.8485, 174.7633, radius);
  const turned = ctx.moonOrbitPosition(date, -36.8485, 174.7633 - 40, radius);
  assert.ok(Math.hypot(turned.x - home.x, turned.y - home.y) > 8);
  assert.ok(Math.abs(Math.hypot(home.x, home.y) - radius * 1.14) > 8);
});

test("Map exposure keeps sunlight stable on reversal while the Moon trails playback", () => {
  assert.equal(ctx.mapExposure(EVENING, ...AUCKLAND, 228, 0).length, 0);
  const forward = ctx.mapExposure(EVENING, ...AUCKLAND, 228, .5);
  const reverse = ctx.mapExposure(EVENING, ...AUCKLAND, 228, -.5);
  assert.deepEqual(forward.map(s => s.sun), reverse.map(s => s.sun));
  assert.notDeepEqual(forward[0].sun, forward.at(-1).sun);
  for (const direction of [-1, 1]) {
    const samples = direction > 0 ? forward : reverse;
    const start = new Date(+EVENING - direction * 3600000);
    assert.deepEqual(samples[0].moon, ctx.moonOrbitPosition(start, ...AUCKLAND, 228));
    const now = ctx.moonOrbitPosition(EVENING, ...AUCKLAND, 228);
    const distance = ({moon}) => Math.hypot(moon.x - now.x, moon.y - now.y);
    assert.ok(distance(samples.at(-1)) < distance(samples[0]));
  }
});

test("lit limb glow samples a continuous mask instead of segmented strokes", () => {
  const sky = fs.readFileSync(path.join(__dirname, "../js/draw/sky.js"), "utf8");
  const limb = sky.slice(sky.indexOf("function limbGradient"), sky.indexOf("function dial"));
  assert.match(limb, /createConicGradient/);
  assert.match(limb, /layer\.save\(\);\s*layer\.globalCompositeOperation = "destination-in";[\s\S]*?layer\.restore\(\);\s*limbGlowKey = key;/);
  assert.match(limb, /limbLightAt/);
  assert.doesNotMatch(limb, /for \(let i = 0; i < 180; i\+\+\)/);
  assert.doesNotMatch(limb, /shadowBlur/);
  const date = new Date("2026-12-23T17:45:00Z");
  const sun = ctx.globeSunlight(date, ...AUCKLAND, 228);
  let previous = ctx.limbLightAt(0, sun);
  let maxStep = 0, night = 1, day = 0;
  for (let i = 1; i <= 720; i++) {
    const light = ctx.limbLightAt(i / 720 * Math.PI * 2, sun);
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
