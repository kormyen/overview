"use strict";

// Keep the full-resolution clock and controls on top. Only composite the
// changing sky at screen resolution, bounded on large and high-DPI screens.
class LightSky {
  wind = [];
  base = document.createElement("canvas");
  canvas = document.createElement("canvas");

  constructor(clock) {
    this.canvas.id = "lightSky";
    clock.before(this.canvas);
  }

  prepare(width, height, scale) {
    this.wind.length = 0;
    const density = Math.min(scale, 1440 / Math.max(width, height));
    const w = Math.round(width * density), h = Math.round(height * density);
    for (const image of [this.base, this.canvas]) {
      if (image.width !== w) image.width = w;
      if (image.height !== h) image.height = h;
    }
    this.width = width;
    this.height = height;
    const c = this.base.getContext("2d");
    c.setTransform(w / width, 0, 0, h / height, w / 2, h / 2);
    return c;
  }

  illuminate(x, y, daylight, strength, rim = 0, glowScale = 1) {
    const c = this.canvas.getContext("2d");
    c.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height,
      this.canvas.width / 2, this.canvas.height / 2);
    const light = this.light = c.createRadialGradient(x, y, 0, x, y, 130 * glowScale);
    const color = daylight ? "255,193,103" : "154,202,255";
    light.addColorStop(0, "rgba(" + color + "," + .18 * strength + ")");
    light.addColorStop(1, "rgba(" + color + ",0)");
    this.rim = rim;
  }

  draw(now, clouds, particles, snow) {
    const {width, height} = this;
    const t = now / 1000;
    const c = this.canvas.getContext("2d");
    c.drawImage(this.base, -width / 2, -height / 2, width, height);
    c.save();
    c.globalAlpha = .5 + .5 * Math.sin(t * 1.3);
    if (this.rim > 0) {
      c.beginPath();
      c.rect(-width / 2, -height / 2, width, height);
      c.arc(0, 0, this.rim, 0, Math.PI * 2, true);
      c.clip("evenodd");
    }
    c.fillStyle = this.light;
    c.fillRect(-width / 2, -height / 2, width, height);
    c.restore();
    c.save();
    this.cloudX = 4 * Math.sin(t * .32);
    this.cloudY = 3 * Math.cos(t * .23);
    c.translate(this.cloudX, this.cloudY);
    clouds.draw(c, width + 10, height + 10);
    c.restore();
    // Move a short highlight along each cached wind ribbon in its forecast direction.
    if (this.wind.length) {
      c.save();
      c.strokeStyle = "#e0fff9";
      c.lineWidth = 1.4;
      c.lineCap = "round";
      for (const {x, y, dx, dy, speed, phase, alpha} of this.wind) {
        const f = (t * speed + phase) % 1;
        const start = 1.6 * f - 1;
        c.globalAlpha = alpha * Math.sin(Math.PI * f) ** 2;
        c.beginPath();
        c.moveTo(x + dx * start, y + dy * start);
        c.lineTo(x + dx * (start + .4), y + dy * (start + .4));
        c.stroke();
      }
      c.restore();
    }
    if (!particles) return;
    // Two overlapping inward passes keep precipitation in its forecast
    // sector. Each pass fades out before its scale resets.
    for (const offset of [0, .5]) {
      const phase = (t * (snow ? .33 : 1.15) + offset) % 1;
      const scale = 1 + (1 - phase) * (snow ? .08 : .17);
      c.save();
      c.globalAlpha = Math.sin(Math.PI * phase) ** 2;
      c.scale(scale, scale);
      c.drawImage(particles, -width / 2, -height / 2, width, height);
      c.restore();
    }
  }
}
