// Optional artwork rebuild. Run with Playwright and Chrome available.
// Only use the clock's own drawing code and fixed examples. No network access.
const {chromium} = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

async function render() {
  const browser = await chromium.launch({channel: "chrome"});
  try {
    const page = await browser.newPage();
    const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
    for (const [, file] of html.matchAll(/<script src="(js\/[^"]+)"/g))
      await page.addScriptTag({path: path.join(root, file)});
    await page.evaluate(() => {
      window.settings = new Proxy({}, {get: (_, key) => ({value: key === "latitude" ? -36.85 : true})});
      window.art = name => {
        const canvas = document.createElement("canvas");
        const c = canvas.getContext("2d");
        if (name.startsWith("loading-")) {
          const source = document.createElement("canvas");
          source.width = source.height = 1600;
          const shared = new DrawShared();
          shared.setSize({height: 512});
          const scene = exampleScene(name === "loading-day" ? 0 : 14);
          const clock = new TimeGregorian(new Date("2026-01-01T00:00:00Z"));
          new DrawSky(shared).display(source.getContext("2d"), 800, 800, clock, scene, null, 180, {}, true);
          canvas.width = canvas.height = 768;
          c.filter = "blur(3.5px)";
          c.drawImage(source, -16, -16, 800, 800);
        } else if (name.startsWith("cloud-")) {
          canvas.width = canvas.height = 1024;
          const image = c.createImageData(1024, 1024);
          for (let j = 0; j < 1024; j++) for (let i = 0; i < 1024; i++) {
            const x = (i - 512) * 1375 / 1024, y = (j - 512) * 1375 / 1024;
            cloudPixel(image.data, (j * 1024 + i) * 4, name.slice(6), x, y, Math.hypot(x,y), 1, true);
          }
          c.putImageData(image, 0, 0);
        } else {
          const [type, rate] = name.split("-");
          const layers = {rain: [], snow: [], storms: [], fog: []};
          // Include two independent passes so cropped phone views retain detail.
          layers[type] = [[0, 1440, +rate], [0, 1440, +rate]];
          const layer = weatherCanvas(1375, 1375, m => m * Math.PI / 720 + Math.PI / 2,
            layers, "particles", 0);
          // Reuse one quadrant. Keep the shape of the fine transparent strokes.
          canvas.width = canvas.height = layer.width / 2;
          c.drawImage(layer, -canvas.width, -canvas.height);
          const image = c.getImageData(0, 0, canvas.width, canvas.height);
          for (let i = 3; i < image.data.length; i += 4) {
            image.data[i] = Math.round(image.data[i] / 4) * 4;
          }
          c.putImageData(image, 0, 0);
        }
        return canvas.toDataURL("image/webp", .94).split(",")[1];
      };
    });
    for (const name of ["loading-day", "loading-night", "cloud-gold", "cloud-silver",
      "cloud-broken", "cloud-veil", "cloud-front", "cloud-cells", "cloud-mist",
      "rain-0.5", "rain-3", "rain-12", "snow-1", "snow-3.6"]) {
      const bytes = await page.evaluate(n => art(n), name);
      fs.writeFileSync(path.join(root, "asset/static", name + ".webp"), Buffer.from(bytes, "base64"));
    }
  } finally {
    await browser.close();
  }
}
render().catch(error => { console.error(error); process.exitCode = 1; });
