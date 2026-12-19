"use strict";

// The dial has a radius of 165 design units. Extend the weather to the actual
// edges of a rectangular screen, and fade it independently of the clock rim.
function weatherCanvas(width, height, a, layers, kind, rotation) {
  const layer = document.createElement("canvas"),
    scale = Math.min(1.8, 1800 / Math.max(width, height));
  layer.width = Math.round(width * scale);
  layer.height = Math.round(height * scale);
  const c = layer.getContext("2d"),
    pi = Math.PI;
  c.setTransform(scale, 0, 0, scale, layer.width / 2, layer.height / 2);
  function dot(x, y, r, col) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * pi);
    c.fillStyle = col;
    c.fill();
  }
  function glow(x, y, r, rgb, k) {
    let g = c.createRadialGradient(x, y, 0, x, y, r);
    for (let [s, v] of [
      [0, 1],
      [0.2, 0.65],
      [0.5, 0.18],
      [1, 0]
    ])
      g.addColorStop(s, "rgba(" + rgb + "," + v * k + ")");
    dot(x, y, r, g);
  }

  let seed = 37;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  function edgeR(u) {
    return Math.min(width / Math.abs(Math.cos(u)), height / Math.abs(Math.sin(u))) / 2;
  }
  for (const [lo, end, amount] of layers.rain) {
    const span = end - lo;
    let f = Math.min(1, Math.log1p(amount) / Math.log(21)),
      count = Math.ceil(((2 + Math.round(24 * f)) * span) / 60);
    for (let j = 0; j < count; j++) {
      let u = a(lo + (span * (j + 0.08 + 0.84 * rand())) / count),
        r = 177 + (edgeR(u) - 196) * (0.05 + 0.92 * rand());
      c.save();
      c.rotate(u);
      c.translate(r, 0);
      c.rotate(-0.31 + 0.12 * rand());
      let depth = rand();
      c.globalAlpha = 0.59 + 0.41 * depth;
      let b = (1.85 + 0.9 * f) * (0.6 + 0.52 * depth),
        l = b * (3 + f * rand() * 4.5);
      let g = c.createLinearGradient(-b, 0, l, 0);
      g.addColorStop(0, "#d1f0ff");
      g.addColorStop(0.34, "#91ccff");
      g.addColorStop(1, "rgba(99,174,255,.14)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(l, 0);
      c.bezierCurveTo(l * 0.6, b * 0.18, b * 0.8, b, 0, b);
      c.arc(0, 0, b, pi / 2, pi * 1.5);
      c.bezierCurveTo(b * 0.8, -b, l * 0.6, -b * 0.18, l, 0);
      c.fill();
      c.restore();
    }
  }

  for (const [start, end] of layers.storms)
    for (let m of [start, end]) {
      c.save();
      c.rotate(a(m));
      c.translate(204, 0);
      const edge = edgeR(a(m)) - 204;
      const L = Math.min(80, edge + 16);
      glow(edge - 5, 0, 58, "132,101,245", 0.76);
      c.scale(1, m === start ? 1 : -1);
      c.lineJoin = "round";
      c.lineCap = "round";
      function bolt(pts, w, trunk = false) {
        // Extend the trunk beyond the viewport. Keep the fine branches near
        // the dial at the same scale even on the long side of a phone.
        if (trunk) {
          let offset = pts[0][1];
          for (let x = L; x < edge + 24;) {
            x += 6 + 11 * rand();
            offset = offset * 0.76 + (rand() - 0.5) * 14;
            pts.unshift([x / L, offset]);
          }
        }
        for (let [weight, col] of [
          [w * 4, "#9265ff44"],
          [w * 1.8, "#cdadff88"],
          [w, "#fff9ff"]
        ]) {
          c.beginPath();
          pts.forEach(([x, y]) => c.lineTo(x * L, y));
          c.strokeStyle = col;
          c.lineWidth = weight;
          c.shadowColor = "#8654ff";
          c.shadowBlur = w * 4;
          c.stroke();
        }
      }
      bolt(
        [
          [0.58, 3],
          [0.52, 9],
          [0.41, 11],
          [0.37, 16],
          [0.27, 18]
        ],
        0.68
      );
      bolt(
        [
          [0.31, 1],
          [0.28, -4],
          [0.17, -7],
          [0.12, -12]
        ],
        0.53
      );
      bolt(
        m === start
          ? [
              [1, -6],
              [0.86, -2],
              [0.81, -4],
              [0.68, 1],
              [0.59, 0],
              [0.55, 4],
              [0.41, 1],
              [0.35, 3],
              [0.31, 1],
              [0.19, 4],
              [0, 0]
            ]
          : [
              [1, 7],
              [0.87, 3],
              [0.81, 5],
              [0.58, 3],
              [0.53, -1],
              [0.42, 0],
              [0.38, -2],
              [0.31, 1],
              [0.12, -2],
              [0, 0]
            ],
        1.72,
        true
      );
      c.restore();
    }

  for (const [begin, end, amount] of layers.snow) {
    const mid = (begin + end) / 2,
      w = (end - begin) / 2;
    for (let j = 0; j < w * Math.min(2, amount + 0.4); j++) {
      let v = rand() * 2 - 1,
        u = a(mid + v * w),
        r = 157 + rand() * (edgeR(u) - 157);
      dot(
        r * Math.cos(u),
        r * Math.sin(u),
        0.8 + rand() ** 2 * 3.2,
        "rgba(245,253,255," + (0.32 + 0.67 * rand()) + ")"
      );
    }
  }

  for (const [begin, end] of layers.fog) {
    const span = end - begin;
    for (let j = 0; j < span * 0.55; j++) {
      const u = a(begin + rand() * span);
      c.save();
      c.rotate(u);
      c.translate(134 + rand() * (edgeR(u) - 112), 0);
      c.rotate(-0.5 + rand());
      c.scale(1.45, 0.35 + rand() * 0.65);
      glow(0, 0, 42 + rand() * 76, "216,230,244", 0.08 + 0.15 * rand());
      c.restore();
    }
  }
  for (const minute of layers.rainbows) {
    c.save();
    c.rotate(a(minute));
    c.translate(211, 0);
    c.lineCap = "round";
    c.shadowBlur = 5;
    ["#bc94ff", "#7baaff", "#57e8dc", "#8eed93", "#ffe480", "#ffab70", "#ff7878"].forEach((color, k) => {
      c.strokeStyle = c.shadowColor = color;
      c.lineWidth = 1.8;
      c.globalAlpha = 0.8;
      c.beginPath();
      c.arc(0, 0, 4.3 + 1.55 * k, -1.43, 1.43);
      c.stroke();
    });
    c.restore();
  }

  if (kind === "aurora" || kind === "meteors") {
    c.save();
    c.rotate(rotation);
    c.scale(width / 500, height / 500);
    drawNightEvent(c, kind, glow, dot);
    c.restore();
  }
  // Keep the centre readable, without a hard boundary at the rim.
  const mask = c.createRadialGradient(0, 0, 58, 0, 0, 265);
  for (let i = 0; i <= 16; i++) {
    const f = i / 16;
    mask.addColorStop(f, "rgba(0,0,0," + f * f * (3 - 2 * f) + ")");
  }
  c.globalCompositeOperation = "destination-in";
  c.fillStyle = mask;
  c.fillRect(-width / 2, -height / 2, width, height);
  return layer;
}
function drawNightEvent(c, kind, glow, dot) {
  const pi = Math.PI;
  if (kind === "aurora") {
    let img = c.createImageData(900, 900),
      z = img.data;
    for (let row = 0; row < 900; row++)
      for (let col = 0; col < 900; col++) {
        let x = col / 1.8 - 250,
          y = row / 1.8 - 250,
          r = Math.hypot(x, y);
        if (r < 125 || y < 5) continue;
        let u = Math.atan2(x, y),
          X = x + 0.19 * y + 4 * Math.sin(y * 0.018 + x * 0.01);
        let wave =
          208 + 17 * Math.sin(3 * u + 0.38) + 10 * Math.sin(7 * u + 0.85) + 5 * Math.sin(15 * u + 0.6);
        let d = r - wave,
          env =
            (0.59 + 0.41 * Math.cos(u * 4 + 0.65)) *
            (0.5 + 0.5 * Math.sin(y * 0.012)) *
            Math.max(0, Math.min(1, (y - 15) / 72));
        let streak =
          0.9 +
          0.045 * Math.sin(X * 1.2) +
          0.06 * Math.sin(X * 2.4) +
          0.13 * Math.sin(X * 0.23) +
          0.08 * Math.cos(X * 0.39);
        let curtain = (d) => (d < 0 ? Math.exp((-d * d) / 169) : Math.exp(-d / 43));
        let g = curtain(d) * streak,
          p = curtain(d - 27 - 14 * Math.sin(6 * u)) * 0.72,
          b = curtain(d + 20) * 0.25;
        let j = (row * 900 + col) * 4;
        z[j] = 30 * g + 170 * p;
        z[j + 1] = 252 * g + 40 * p + 170 * b;
        z[j + 2] = 154 * g + 226 * p + 245 * b;
        z[j + 3] = 255 * env * Math.min(1, g + p + b);
      }
    const curtainLayer = document.createElement("canvas");
    curtainLayer.width = curtainLayer.height = 900;
    curtainLayer.getContext("2d").putImageData(img, 0, 0);
    c.drawImage(curtainLayer, -250, -250, 500, 500);
  }
  if (kind === "meteors") {
    c.globalCompositeOperation = "lighter";
    for (let [x, y, l, w] of [
      [-226, 142, 110, 1.18],
      [-150, 224, 98, 0.82],
      [116, 229, 122, 1.36],
      [167, 220, 70, 0.65]
    ]) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.atan2(-200 - y, 750 - x));
      let g = c.createLinearGradient(0, 0, l, 0);
      g.addColorStop(0, "#fff8e6");
      g.addColorStop(0.12, "#c9eaff");
      g.addColorStop(0.5, "rgba(117,191,255,.46)");
      g.addColorStop(1, "rgba(114,164,255,0)");
      c.fillStyle = g;
      c.shadowColor = "#83bfff";
      c.shadowBlur = 7;
      c.beginPath();
      c.moveTo(0, -w);
      c.lineTo(l, 0);
      c.lineTo(0, w);
      c.fill();
      glow(0, 0, 10 * w, "111,182,255", 0.57);
      dot(0, 0, w * 1.25, "#fff7dd");
      c.restore();
    }
  }
}

// Sample continuous cloud cover around the clock. Smooth the boundaries of
// adjacent hours together so a long cloudy spell forms one connected bank.
function cloudCoverage(layers) {
  const cover = new Float32Array(1440),
    storm = new Float32Array(1440);
  for (const [start, end, amount, dark] of layers.clouds) {
    cover.fill(amount, start, end);
    if (dark) storm.fill(amount, start, end);
  }
  for (const [start, end] of layers.snow) {
    for (let m = start; m < end; m++) cover[m] = Math.max(cover[m], 0.7);
  }
  function smooth(values) {
    // Two moving averages give a triangular filter that wraps at midnight.
    const tmp = new Float32Array(1440);
    for (const [src, dest] of [
      [values, tmp],
      [tmp, values]
    ]) {
      let sum = 0;
      for (let m = -30; m <= 30; m++) sum += src[(m + 1440) % 1440];
      for (let m = 0; m < 1440; m++) {
        dest[m] = sum / 61;
        sum += src[(m + 31) % 1440] - src[(m + 1410) % 1440];
      }
    }
  }
  smooth(cover);
  smooth(storm);
  return { cover, storm };
}

// Crossfade cached weather textures. On a second change during a fade,
// start from the visible blend so rapid time travel does not flash.
class WeatherFade {
  constructor() {
    this.image = null;
    this.tint = SKY_TINT.clear;
    this.fromTint = SKY_TINT.clear;
    this.progress = 1;
  }

  update(key, render, target, now, reduced) {
    const changed = key !== (this.key ?? null);
    const jump = target.some((v, i) => Math.abs(v - this.tint[i]) > (i === 3 ? 0.025 : 8));
    const retarget =
      jump &&
      (this.progress === 1 || target.some((v, i) => Math.abs(v - this.target[i]) > (i === 3 ? 0.025 : 8)));
    this.target = target;
    if (changed || retarget) {
      if (changed || (this.progress < 1 && this.blending)) {
        this.previous = this.progress < 1 ? this.snapshot() : this.image;
        this.blending = true;
        if (changed) this.image = render();
        this.key = key;
      }
      this.fromTint = this.tint;
      this.start = now;
    }
    this.progress = reduced || this.start == null ? 1 : skyEase((now - this.start) / 1500);
    if (this.progress === 1) {
      this.previous = null;
      this.blending = false;
      this.tint = target;
      return;
    }
    const a = this.fromTint[3] * (1 - this.progress),
      b = target[3] * this.progress;
    const channel = (i) => (a * this.fromTint[i] + b * target[i]) / (a + b);
    this.tint = a + b ? [channel(0), channel(1), channel(2), a + b] : SKY_TINT.clear;
  }

  snapshot() {
    if (!this.blending) return this.image;
    if (this.progress === 0) return this.previous;
    const source = this.image || this.previous;
    if (!source) return null;
    const canvas = document.createElement("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    this.draw(canvas.getContext("2d"), 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  draw(c, x, y, width, height) {
    c.save();
    if (this.previous) {
      c.globalAlpha = 1 - this.progress;
      c.drawImage(this.previous, x, y, width, height);
    }
    if (this.image) {
      c.globalAlpha = this.blending ? this.progress : 1;
      c.drawImage(this.image, x, y, width, height);
    }
    c.restore();
  }
}

function CloudLayer() {
  // Clip the drift to the viewport so it cannot change mobile page dimensions.
  const viewport = document.createElement("div");
  viewport.className = "cloud-viewport";
  document.body.append(viewport);
  let key, current;
  this.hide = () => {
    viewport.replaceChildren();
    current = key = null;
  };

  this.update = (width, height, layers, rotation) => {
    if (!layers.clouds.length && !layers.snow.length) {
      if (current) fadeOut();
      current = key = null;
      return;
    }
    const next = JSON.stringify([width, height, Math.round(rotation * 100), layers.clouds, layers.snow]);
    if (key === next) return;
    key = next;

    // Render a soft texture only when the forecast or layout changes. The
    // compositor moves it independently of the clock's one-second updates.
    const canvas = document.createElement("canvas");
    canvas.className = "cloud-cover";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    const scale = 300 / Math.max(width, height);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(canvas.width, canvas.height);
    const { cover, storm } = cloudCoverage(layers);
    const unit = 500 / Math.min(canvas.width, canvas.height);
    for (let row = 0; row < canvas.height; row++) {
      const y = (row - canvas.height / 2) * unit;
      for (let col = 0; col < canvas.width; col++) {
        const x = (col - canvas.width / 2) * unit;
        const angle = Math.atan2(y, x) - rotation - Math.PI / 2;
        const minute = Math.floor(((angle * 720) / Math.PI + 2880) % 1440);
        const density = cover[minute];
        if (density < 0.001) continue;
        const dark = storm[minute] / density;
        const d = Math.hypot(x, y);
        const warp = y + 27 * Math.sin(x / 80 + y / 102) + 16 * Math.sin(x / 51 - y / 83);
        const folds =
          0.48 +
          0.16 * Math.sin(warp / 31 + x / 97) +
          0.12 * Math.cos(x / 53 - warp / 48) +
          0.08 * Math.sin(warp / 18 - x / 40) +
          0.045 * Math.cos(x / 22 + warp / 13);
        const i = (row * canvas.width + col) * 4;
        image.data[i] = 192 - 96 * dark;
        image.data[i + 1] = 216 - 116 * dark;
        image.data[i + 2] = 240 - 76 * dark;
        image.data[i + 3] = 215 * density * folds * skyEase((d - 95) / 172);
      }
    }
    ctx.putImageData(image, 0, 0);
    if (current) fadeOut();
    current = canvas;
    // Establish the initial opacity before starting the transition, including
    // on mobile browsers without support for CSS starting styles.
    canvas.style.opacity = "0";
    viewport.append(canvas);
    getComputedStyle(canvas).opacity;
    canvas.style.opacity = "1";
  };

  function fadeOut() {
    const old = current;

    old.style.opacity = "0";
    old.addEventListener("transitionend", () => old.remove(), { once: true });
    setTimeout(() => old.remove(), 1600);
  }
}
