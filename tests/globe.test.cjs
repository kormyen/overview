const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SunCalc = require("../js/lib/suncalc.js");

const ctx = vm.createContext({console, Math, Date});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/earth/globe.js"), "utf8"), ctx);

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

test("globe pan follows the pointer and stays on the sphere", () => {
  const next = ctx.panGlobe(...AUCKLAND, 40, 20, 228);
  assert.ok(next.lon < AUCKLAND[1]);
  assert.ok(next.lat > AUCKLAND[0]);
  assert.ok(Math.abs(next.lat) <= 90);
  assert.ok(next.lon >= -180 && next.lon <= 180);
});
