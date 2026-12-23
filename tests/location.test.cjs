const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load() {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/settings/worldmap.js"), "utf8"), context);
  vm.runInContext(
    "Object.assign(this, {WORLD_MAP, WORLD_COAST_PATHS, wrapLongitude, clampLatitude, projectMap, unprojectMap, formatMapLocation, locationDraft, previewLocation, confirmLocation, cancelLocation})",
    context
  );
  return context;
}

test("longitude wraps cleanly into [-180, 180] and latitude clamps to the poles", () => {
  const {wrapLongitude, clampLatitude} = load();
  assert.equal(wrapLongitude(180), -180);
  assert.equal(wrapLongitude(-180), -180);
  assert.equal(wrapLongitude(190), -170);
  assert.equal(wrapLongitude(-190), 170);
  assert.equal(wrapLongitude(540), -180);
  assert.equal(clampLatitude(95), 90);
  assert.equal(clampLatitude(-120), -90);
  assert.equal(clampLatitude(-36.85), -36.85);
});

test("equirectangular projection maps Auckland and the map corners", () => {
  const {projectMap, unprojectMap, WORLD_MAP} = load();
  const northWest = projectMap(90, -180);
  assert.equal(northWest.x, 0);
  assert.equal(northWest.y, 0);
  const southEast = projectMap(-90, 180);
  assert.equal(southEast.x, WORLD_MAP.width);
  assert.equal(southEast.y, WORLD_MAP.height);
  const auckland = projectMap(-36.85, 174.76);
  assert.ok(Math.abs(auckland.x - (174.76 + 180) / 360 * 720) < 1e-9);
  assert.ok(Math.abs(auckland.y - (90 + 36.85) / 180 * 360) < 1e-9);
  const back = unprojectMap(auckland.x, auckland.y);
  assert.ok(Math.abs(back.lat + 36.85) < 1e-9);
  assert.ok(Math.abs(back.lon - 174.76) < 1e-9);
  const wrapped = unprojectMap(-10, 180);
  assert.equal(wrapped.lon, 175);
  assert.equal(wrapped.lat, 0);
});

test("location labels format hemispheres, tenths and the selected zone", () => {
  const {formatMapLocation} = load();
  assert.equal(formatMapLocation(-36.85, 174.76, "Pacific/Auckland"), "36.9° S, 174.8° E · Pacific/Auckland");
  assert.equal(formatMapLocation(51.5, -0.12, ""), "51.5° N, 0.1° W · Device time");
});

test("preview stays local until confirm, and cancel restores the saved pin", () => {
  const {locationDraft, previewLocation, confirmLocation, cancelLocation} = load();
  const saved = {lat: -36.85, lon: 174.76, zone: "Pacific/Auckland", name: ""};
  const draft = locationDraft(saved);
  assert.equal(draft.dirty, false);
  const preview = previewLocation(draft, 51.5074, -0.1278, {zone: "Europe/London", name: "London"});
  assert.equal(preview.dirty, true);
  assert.equal(preview.lat, 51.5074);
  assert.equal(preview.zone, "Europe/London");
  const confirmed = confirmLocation(preview);
  assert.equal(confirmed.lat, 51.5074);
  assert.equal(confirmed.lon, -0.1278);
  assert.equal(confirmed.zone, "Europe/London");
  assert.equal(confirmed.name, "London");
  const cancelled = cancelLocation(saved);
  assert.equal(cancelled.lat, saved.lat);
  assert.equal(cancelled.lon, saved.lon);
  assert.equal(cancelled.zone, saved.zone);
  assert.equal(cancelled.dirty, false);
  const dragged = previewLocation(preview, 100, 190);
  assert.equal(dragged.lat, 90);
  assert.equal(dragged.lon, -170);
  assert.equal(dragged.zone, "Europe/London");
  assert.equal(dragged.name, "");
});

test("coastline paths come from Natural Earth and stay inside the map", () => {
  const {WORLD_COAST_PATHS, WORLD_MAP} = load();
  assert.ok(WORLD_COAST_PATHS.length > 100);
  assert.match(WORLD_COAST_PATHS[0], /^M[\d.]+ [\d.]+L/);
  for (const path of WORLD_COAST_PATHS) {
    const numbers = path.match(/-?\d+(?:\.\d+)?/g).map(Number);
    for (let i = 0; i < numbers.length; i += 2) {
      assert.ok(numbers[i] >= -1 && numbers[i] <= WORLD_MAP.width + 1);
      assert.ok(numbers[i + 1] >= -1 && numbers[i + 1] <= WORLD_MAP.height + 1);
    }
  }
});
