const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SunCalc = require("../js/lib/suncalc.js");

const ctx = vm.createContext({console, Math, Date});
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

test("drag solar time moves continuously with longitude and release can snap to Auckland", () => {
  const instant = new Date("2026-12-23T07:11:00Z");
  const start = ctx.solarOffsetMinutes(instant, "Pacific/Auckland");
  assert.equal(start, 13 * 60);
  const nudged = ctx.dragSolarOffset(start, -3);
  assert.ok(Math.abs(nudged - (start - 12)) < 1e-9);
  const clock = new ctx.TimeGregorian(instant);
  clock.offset = 0;
  clock.update("Pacific/Auckland", +instant, nudged);
  assert.equal(+clock.currentDate, +instant);
  const wall = ctx.clockWall(clock);
  assert.equal(wall.getUTCHours(), 19);
  assert.equal(wall.getUTCMinutes(), 59);
  clock.update("Pacific/Auckland", +instant, null);
  assert.equal(ctx.wallTime(clock.currentDate, clock.zone).getUTCHours(), 20);
  assert.equal(ctx.timezoneAt(-36.8485, 174.7633), "Pacific/Auckland");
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
