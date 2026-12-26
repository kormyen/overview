const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("SDR skips GPU setup and a display change cancels pending HDR setup", async () => {
  const display = new EventTarget();
  display.matches = false;
  let requests = 0, destroyed = 0;
  const device = {destroy() { destroyed++; }};
  const pending = Promise.withResolvers();
  const adapter = {requestDevice: () => pending.promise};
  const gpu = {requestAdapter: async () => { requests++; return adapter; }};
  const DialHighlights = vm.runInNewContext(
    fs.readFileSync(require.resolve("../js/draw/hdr.js"), "utf8") + "\nDialHighlights",
    {matchMedia: () => display, navigator: {gpu}}
  );
  const highlights = new DialHighlights({}, assert.fail);
  highlights.draw(1, true);
  assert.equal(requests, 0);
  display.matches = true;
  display.dispatchEvent(new Event("change"));
  await new Promise(resolve => setImmediate(resolve));
  display.matches = false;
  display.dispatchEvent(new Event("change"));
  pending.resolve(device);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests, 1);
  assert.equal(destroyed, 1);
});

test("star intensity follows the star setting and a 1x setting adds no light", () => {
  const alpha = [];
  const c = {
    resetTransform() {}, clearRect() {}, setTransform() {},
    beginPath() {}, arc() {}, fill() { alpha.push(this.globalAlpha); }
  };
  const settings = {hdr: {stars: 3}};
  const SkyHighlights = vm.runInNewContext(
    fs.readFileSync(require.resolve("../js/draw/hdr.js"), "utf8") + "\nSkyHighlights",
    {settings, document: {createElement: () => ({getContext: () => c})}}
  );
  const mask = new SkyHighlights().begin(390, 844, 1);
  mask.spot(150, 250, 1, mask.level.stars, .5);
  mask.spot(150, 250, 1, mask.level.stars);
  settings.hdr.stars = 1;
  mask.spot(150, 250, 1, mask.level.stars);
  assert.deepEqual(alpha, [.2, .4]);
});

test("HDR follows displayed minutes in either direction across both horizons", () => {
  const ctx = vm.createContext({});
  for (const file of ["data/weather/scenes", "draw/hdr"])
    vm.runInContext(fs.readFileSync(require.resolve("../js/" + file + ".js"), "utf8"), ctx);
  const band = {rise: .25, set: .75};
  const at = t => ctx.hdrDaylight(ctx.sunlightAt(band, t).distance);
  assert.equal(at(318).day, 0);
  assert.equal(at(360).day, .5);
  assert.equal(at(402).day, 1);
  assert.equal(at(360).uv, 0);
  assert.equal(at(405).uv, .5);
  assert.equal(at(450).uv, 1);
  const minutes = Array.from({length: 181}, (_, i) => 300 + i);
  const dawn = minutes.map(at);
  const dusk = minutes.map(t => at(1440 - t));
  assert.deepEqual(dawn, dusk);
  assert.deepEqual(minutes.reverse().map(at).reverse(), dawn);
  for (const key of ["day", "uv"]) {
    for (let i = 1; i < dawn.length; i++) {
      const step = dawn[i][key] - dawn[i - 1][key];
      assert.ok(step >= 0 && step < .018);
    }
  }
});
