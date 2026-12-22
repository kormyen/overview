const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("both clock backgrounds and all static weather textures are packaged", () => {
  for (const name of ["loading-day", "loading-night", "cloud-gold", "cloud-silver",
    "cloud-broken", "cloud-veil", "cloud-front", "cloud-cells", "cloud-mist",
    "rain-0.5", "rain-3", "rain-12", "snow-1", "snow-3.6"]) {
    const image = fs.readFileSync(path.join(__dirname, "../asset/static", name + ".webp"));
    assert.equal(image.toString("ascii", 8, 12), "WEBP", name);
  }
});

test("only fetch each texture once, redraw in batches and fall back on failure", () => {
  const images = [];
  class Image { constructor() { images.push(this); } }
  const StaticWeather = vm.runInNewContext(
    fs.readFileSync(require.resolve("../js/draw/static.js"), "utf8") + "\nStaticWeather",
    {Image, setTimeout, clearTimeout}
  );
  let draws = 0;
  const art = new StaticWeather(() => draws++);
  const layers = {rain: [[0, 60, 2], [60, 120, 3]], snow: [[180, 240, 4]]};
  art.precipitation(layers);
  assert.equal(images.length, 2);
  images[0].onload();
  assert.equal(draws, 0);
  images[1].onerror();
  assert.equal(draws, 1);
  assert.equal(art.pending, 0);
  assert.equal(art.precipitation(layers), false);
  assert.equal(images.length, 2);
});
