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
    navigator: {}, Event, EventTarget,
    console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/settings/settings.js"), "utf8"), context);
  vm.runInContext("Object.assign(this, {Settings, applyDeviceTimeZone})", context);
  return {context, cache};
}

test("quality defaults to Automatic and migrates saved animation settings", () => {
  const {context, cache} = load();
  const read = () => context.readQuality(context.localStorage);
  assert.equal(read(), "Automatic");
  cache.set("sky-automaticQuality", "false");
  assert.equal(read(), "High");
  cache.set("sky-lowPerformance", "true");
  assert.equal(read(), "Low");
  cache.set("sky-automaticQuality", "true");
  assert.equal(read(), "Automatic");
  cache.clear();
  cache.set("sky-constantAnimation", "false");
  assert.equal(read(), "Low");
  for (const choice of ["Automatic", "High", "Medium", "Low"]) {
    cache.set("sky-quality", choice);
    assert.equal(read(), choice);
  }
  cache.set("sky-quality", "unknown");
  assert.equal(read(), "Low");
});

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
  settings.container = new EventTarget();
  let updated;
  settings.container.addEventListener("input", () => updated = cache.get("settingZone"));
  context.navigator.geolocation = {
    getCurrentPosition(success) {
      success({coords: {latitude: 51.5, longitude: -0.12}});
    }
  };

  settings.requestBrowserGeolocation();

  assert.equal(updated, "Europe/London");
  assert.equal(settings.latitude.value, 51.5);
  assert.equal(settings.longitude.value, -0.12);
  assert.equal(settings.chartDatum.value, "");
  assert.equal(settings.zone.value, "Europe/London");
  assert.equal(cache.get("settingZone"), "Europe/London");
});

test("late callbacks cannot overwrite a newer location or disable a new request", () => {
  const {context, cache} = load();
  const settings = new context.Settings();
  settings.geolocation = field(true);
  settings.zone = zoneSelect("Pacific/Auckland");
  settings.latitude = field(-36.85);
  settings.longitude = field(174.76);
  settings.chartDatum = field("1.94");
  const requests = [];
  context.navigator.geolocation = {
    getCurrentPosition(success, failure) { requests.push({success, failure}); }
  };
  settings.requestBrowserGeolocation();
  settings.requestBrowserGeolocation();
  settings.requestBrowserGeolocation();
  requests[0].failure();
  requests[1].success({coords: {latitude: 10, longitude: 20}});
  assert.equal(settings.geolocation.value, true);
  assert.equal(settings.latitude.value, -36.85);
  assert.equal(cache.has("settingZone"), false);
  requests[2].success({coords: {latitude: 51.5, longitude: -0.12}});
  assert.equal(settings.latitude.saved, 51.5);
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

test("a city selection wins over pending GPS and dragging clears the city name", () => {
  const {context, cache} = load();
  const settings = new context.Settings();
  settings.geolocation = field(true);
  settings.chartDatum = field("1.94");
  settings.latitude = field(-36.85);
  settings.longitude = field(174.76);
  settings.zone = zoneSelect("Pacific/Auckland");
  let finish;
  context.navigator.geolocation = {getCurrentPosition(success) { finish = success; }};
  settings.requestBrowserGeolocation();
  settings.setLocation(51.5, -.12, "Europe/London", "London");
  finish({coords: {latitude: 10, longitude: 20}});
  assert.equal(settings.latitude.saved, 51.5);
  assert.equal(cache.get("settingCity"), "London");
  assert.equal(settings.geolocation.saved, false);
  assert.equal(settings.chartDatum.saved, "");
  settings.chartDatum.setValue("2");
  settings.setLocation(51.5, -.12, "Europe/London", "London");
  assert.equal(settings.chartDatum.value, "2");
  settings.setLocation(52, 0, "Europe/London");
  assert.equal(cache.get("settingCity"), "");
  assert.equal(settings.chartDatum.saved, "");
});

test("clearing city search discards an in-flight response and cancels queued requests", async () => {
  const pending = new Map();
  let timer;
  const ctx = vm.createContext({
    URLSearchParams, AbortController,
    setTimeout(fn) { timer = fn; },
    clearTimeout() { timer = null; },
    fetch(url, {signal}) {
      return new Promise(resolve => pending.set(new URL(url).searchParams.get("name"), {signal, resolve}));
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/settings/citysearch.js"), "utf8"), ctx);
  const CitySearch = vm.runInContext("CitySearch", ctx);
  const input = {addEventListener(type, fn) { this[type] = fn; }};
  const status = {};
  const results = {childElementCount: 0, replaceChildren() {}};
  const fields = {"#locationSearch": input, "#locationStatus": status, "#locationResults": results};
  const search = new CitySearch({querySelector: id => fields[id], addEventListener() {}});
  input.value = "London";
  input.input();
  const old = timer();
  input.value = "Paris";
  input.input();
  assert.equal(pending.get("London").signal.aborted, true);
  search.clear();
  assert.equal(timer, null);
  pending.get("London").resolve({ok: true, json: async () => ({results: []})});
  await old;
  assert.equal(status.textContent, "");
  assert.equal(input.value, "");
});
