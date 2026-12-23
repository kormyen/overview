const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load(timeZone = "Europe/London") {
  const cache = new Map();
  const context = vm.createContext({
    Intl: {
      DateTimeFormat() {
        return {resolvedOptions: () => ({timeZone})};
      }
    },
    localStorage: {
      getItem: key => cache.get(key) ?? null,
      setItem: (key, value) => cache.set(key, String(value))
    },
    navigator: {},
    console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/settings/settings.js"), "utf8"), context);
  vm.runInContext("Object.assign(this, {Settings, applyDeviceTimeZone})", context);
  return {context, cache};
}

function field(value) {
  return {
    value,
    saved: value,
    setValue(next) { this.value = next; },
    save() { this.saved = this.value; }
  };
}

function zoneSelect(value, names = ["", "Pacific/Auckland", "Europe/London", "UTC"]) {
  return {value, options: names.map(name => ({value: name}))};
}

test("device time zone helper keeps a supported IANA name and otherwise follows device time", () => {
  const {context, cache} = load("Europe/London");
  const zone = zoneSelect("Pacific/Auckland");
  assert.equal(context.applyDeviceTimeZone(zone), "Europe/London");
  assert.equal(zone.value, "Europe/London");
  assert.equal(cache.get("settingZone"), "Europe/London");

  const unsupported = load("Mars/Olympus");
  const fallback = zoneSelect("Pacific/Auckland");
  assert.equal(unsupported.context.applyDeviceTimeZone(fallback), "");
  assert.equal(fallback.value, "");
  assert.equal(unsupported.cache.get("settingZone"), "");
});

test("browser geolocation updates coordinates and the device time zone", () => {
  const {context, cache} = load("Europe/London");
  const settings = new context.Settings();
  settings.geolocation = field(true);
  settings.chartDatum = field("1.94");
  settings.latitude = field(-36.85);
  settings.longitude = field(174.76);
  settings.zone = zoneSelect("Pacific/Auckland");
  context.navigator.geolocation = {
    getCurrentPosition(success) {
      success({coords: {latitude: 51.5, longitude: -0.12}});
    }
  };

  settings.requestBrowserGeolocation();

  assert.equal(settings.latitude.value, 51.5);
  assert.equal(settings.longitude.value, -0.12);
  assert.equal(settings.chartDatum.value, "");
  assert.equal(settings.zone.value, "Europe/London");
  assert.equal(cache.get("settingZone"), "Europe/London");
});

test("failed or cancelled geolocation leaves the saved time zone unchanged", () => {
  const {context, cache} = load("Europe/London");
  cache.set("settingZone", "Pacific/Auckland");
  const settings = new context.Settings();
  settings.geolocation = field(true);
  settings.chartDatum = field("1.94");
  settings.latitude = field(-36.85);
  settings.longitude = field(174.76);
  settings.zone = zoneSelect("Pacific/Auckland");

  settings.requestBrowserGeolocation();
  assert.equal(settings.geolocation.value, false);
  assert.equal(settings.zone.value, "Pacific/Auckland");
  assert.equal(cache.get("settingZone"), "Pacific/Auckland");

  settings.geolocation.setValue(true);
  context.navigator.geolocation = {
    getCurrentPosition(success) {
      settings.geolocation.value = false;
      success({coords: {latitude: 51.5, longitude: -0.12}});
    }
  };
  settings.requestBrowserGeolocation();
  assert.equal(settings.latitude.value, -36.85);
  assert.equal(settings.zone.value, "Pacific/Auckland");
  assert.equal(cache.get("settingZone"), "Pacific/Auckland");
});
