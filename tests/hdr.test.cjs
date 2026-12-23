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
