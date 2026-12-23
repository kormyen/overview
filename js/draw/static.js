"use strict";

// These are unlit textures, never forecasts. Only fetch shapes in use.
// If an asset is unavailable the normal procedural renderer still works.
class StaticWeather {
  images = new Map();
  version = 0;
  pending = 0;

  constructor(refresh) {
    this.refresh = refresh;
  }

  get(name) {
    if (!this.images.has(name)) {
      const image = new Image();
      this.images.set(name, null);
      this.pending++;
      const finish = value => {
        clearTimeout(timeout);
        image.onload = image.onerror = null;
        this.images.set(name, value);
        // Batch images that finish together, even on a cold cache.
        if (--this.pending === 0) {
          this.version++;
          this.refresh();
        }
      };
      const timeout = setTimeout(() => finish(false), 5000);
      image.onload = () => finish(image);
      image.onerror = () => finish(false);
      image.src = "asset/static/" + name + ".webp";
    }
    return this.images.get(name);
  }

  clouds(canvas, layers, rotation) {
    const {shapes} = cloudCoverage(layers);
    const {width, height} = canvas;
    const span = Math.min(width, height) * 2.5;
    if (!shapes.size || Math.max(width, height) > span + 1) return false;
    const fields = Array.from(shapes, ([name, weights]) => [this.get("cloud-" + name), weights]);
    if (fields.some(([image]) => image === false)) return false;

    const ctx = canvas.getContext("2d");
    const scratch = this.scratch ??= document.createElement("canvas");
    if (scratch.width !== width) scratch.width = width;
    if (scratch.height !== height) scratch.height = height;
    const c = scratch.getContext("2d");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [image, weights] of fields) {
      c.clearRect(0, 0, width, height);
      if (image) c.drawImage(image, (width - span) / 2, (height - span) / 2, span, span);
      else {
        // A soft bank carries the correct coverage while the texture loads.
        const haze = c.createRadialGradient(width/2, height/2, span*.05, width/2, height/2, span*.2);
        haze.addColorStop(0, "#cadbeb00");
        haze.addColorStop(1, "#cadbeb88");
        c.fillStyle = haze;
        c.fillRect(0, 0, width, height);
      }
      const mask = c.createConicGradient(rotation + Math.PI / 2, width / 2, height / 2);
      for (let m = 0; m <= 1440; m += 5)
        mask.addColorStop(m / 1440, `rgba(255,255,255,${weights[m % 1440]})`);
      c.globalCompositeOperation = "destination-in";
      c.fillStyle = mask;
      c.fillRect(0, 0, width, height);
      c.globalCompositeOperation = "source-over";
      if (typeof readViewMode === "function" && readViewMode() === "map") softenCloudMask(c, width, height);
      ctx.drawImage(scratch, 0, 0);
    }
    ctx.restore();
    return true;
  }

  precipitation(layers) {
    const sectors = [];
    for (const [start, end, rate] of layers.rain) {
      const strength = rate < 1.5 ? .5 : rate < 7.5 ? 3 : 12;
      sectors.push([start, end, this.get("rain-" + strength), Math.min(1, .6 + .4 * rate / strength)]);
    }
    for (const [start, end, rate] of layers.snow)
      sectors.push([start, end, this.get(rate > 1.75 ? "snow-3.6" : "snow-1"), Math.min(1, .5 + rate * .5)]);
    if (sectors.some(([, , image]) => image === false)) return false;
    return sectors;
  }

  drawPrecipitation(c, sectors, angle) {
    for (const [start, end, image, alpha] of sectors) {
      if (!image) continue;
      c.save();
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 1000, angle(start), angle(end));
      c.clip();
      c.globalAlpha = alpha;
      for (let i = 0; i < 4; i++) {
        c.drawImage(image, 0, 0, 687.5, 687.5);
        c.rotate(Math.PI / 2);
      }
      c.restore();
    }
  }
}
