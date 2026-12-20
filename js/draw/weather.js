"use strict";

// Leave room outside the hour marks for the wave contour.
const SKY_SIZE = 550;

// Radial glints vary in brightness independently of their length.
function drawRainGlint(c, intensity, rand) {
  const depth = rand();
  const length = 54 * (.42 + depth) * (.6 + intensity);
  const gradient = c.createLinearGradient(0, 0, length, 0);
  gradient.addColorStop(0, "#f0fbff00");
  gradient.addColorStop(.14, "#ffffff");
  gradient.addColorStop(.55, "#a8d9ff8a");
  gradient.addColorStop(1, "#9cdcff00");
  c.globalAlpha = .12 + .88 * rand() ** 1.7;
  c.lineWidth = .65 + .45 * depth;
  c.strokeStyle = gradient;
  c.shadowBlur = 7;
  c.shadowColor = "#91dcff";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(length, 0);
  c.stroke();
}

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
    const f = Math.min(1, Math.log1p(amount) / Math.log(21)),
      count = Math.ceil(1.5 * Math.ceil(((2 + Math.round(24 * f)) * span) / 60));
    for (let j = 0; j < count; j++) {
      let u = a(lo + (span * (j + 0.08 + 0.84 * rand())) / count),
        r = 177 + (edgeR(u) - 196) * (0.05 + 0.92 * rand());
      c.save();
      c.rotate(u);
      c.translate(r, 0);
      drawRainGlint(c, f, rand);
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
      glow(edge, 0, 205, "137,46,255", 0.72);
      glow(edge - 5, 0, 94, "210,143,255", 0.87);
      glow(edge - 5, 0, 35, "244,208,255", 0.72);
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
          [w * 10, "#983aff35"],
          [w * 4, "#bd7aff77"],
          [w * 1.8, "#cdadff88"],
          [w, "#fff9ff"]
        ]) {
          c.beginPath();
          pts.forEach(([x, y]) => c.lineTo(x * L, y));
          c.strokeStyle = col;
          c.lineWidth = weight;
          c.shadowColor = "#b066ff";
          c.shadowBlur = weight * 1.6 + 3;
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
    for (let j = 0; j < 2.5 * w * Math.min(2, amount + 0.4); j++) {
      let v = rand() * 2 - 1,
        u = a(mid + v * w),
        r = 157 + rand() * (edgeR(u) - 157);
      dot(
        r * Math.cos(u),
        r * Math.sin(u),
        0.24 + rand() ** 2 * 0.78,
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
  if (kind === "meteors") {
    drawStarRiver(c, width, height, rotation, glow, dot);
  } else if (kind === "aurora") {
    c.save();
    c.rotate(rotation);
    c.scale(width / 500, height / 500);
    drawAurora(c);
    c.restore();
  }
  if (kind !== "meteors") {
    // Keep the centre readable, without a hard boundary at the rim.
    const mask = c.createRadialGradient(0, 0, 58, 0, 0, 265);
    for (let i = 0; i <= 16; i++) {
      const f = i / 16;
      mask.addColorStop(f, "rgba(0,0,0," + f * f * (3 - 2 * f) + ")");
    }
    c.globalCompositeOperation = "destination-in";
    c.fillStyle = mask;
    c.fillRect(-width / 2, -height / 2, width, height);
    c.globalCompositeOperation = "source-over";
  }
  for (const minute of layers.rainbows) {
    c.save();
    const angle = a(minute);
    c.rotate(angle);
    c.translate(165, 0);
    const reach = edgeR(angle) - 165;
    // Start the spectrum just behind the rim. Its axis stays on the event minute.
    const colors = ["#be66ff", "#537aff", "#29eaff", "#45ff98", "#fff854", "#ff9938", "#ff476d"];
    const length = Math.hypot(width, height);
    for (const [spread, alpha] of [[.9, .32], [.56, .46], [.34, .68], [.23, 1]]) {
      const spectrum = c.createConicGradient(-pi, -14, 0);
      const half = Math.atan(spread * Math.min(1, 190 / reach)) / (2 * pi);
      spectrum.addColorStop(.5 - half, colors[0] + "00");
      colors.forEach((color, i) => spectrum.addColorStop(.5 + (i - 3) * half / 4.6, color));
      spectrum.addColorStop(.5 + half, colors.at(-1) + "00");
      c.fillStyle = spectrum;
      c.globalAlpha = alpha;
      c.fillRect(0, -length / 2, length, length);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = "screen";
    glow(reach * .8, -reach * .21, reach * .56, "120,128,255", .52);
    glow(reach * .8, reach * .21, reach * .56, "255,114,69", .52);
    glow(0, 0, 42, "255,241,203", .65);
    glow(0, 0, 14, "255,254,236", 1);
    dot(0, 0, 2.2, "#fffef2");
    c.restore();
  }

  return layer;
}
function drawAurora(c) {
  let img = c.createImageData(900, 900),
    z = img.data;
  for (let row = 0; row < 900; row++)
    for (let col = 0; col < 900; col++) {
      let x = col / 1.8 - 250,
        y = row / 1.8 - 250,
        r = Math.hypot(x, y);
      if (r < 125 || y < 5) continue;
      const u = Math.atan2(x, y);
      let wave =
        208 + 17 * Math.sin(3 * u + 0.38) + 10 * Math.sin(7 * u + 0.85) + 5 * Math.sin(15 * u + 0.6);
      let d = r - wave,
        env =
          (0.59 + 0.41 * Math.cos(u * 4 + 0.65)) *
          (0.5 + 0.5 * Math.sin(y * 0.012)) *
          Math.max(0, Math.min(1, (y - 15) / 72));
      // A broad, smooth falloff on both sides of each ribbon.
      const curtain = offset => Math.exp(-((offset / (offset < 0 ? 19 : 48)) ** 2));
      const g = curtain(d) * .9,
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

// Cache the violet river and its stars separately from the moving meteors.
function drawStarRiver(c, width, height, rotation, glow, dot) {
  let seed = 37;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const rgb = "177,134,255";
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  c.save();
  c.globalCompositeOperation = "lighter";
  c.save();
  c.translate(-sin * width * .28, cos * height * .28);
  c.rotate(rotation - Math.atan(.55 * Math.min(1, height / width)));
  for (let i = 0; i < 4400; i++) {
    const x = (rand() - .5) * Math.hypot(width, height);
    const y = (rand() + rand() + rand() - 1.5) * 97;
    if (i < 32) glow(x, y, 64 + rand() * 100, rgb, .062);
    dot(x, y, .15 + rand() ** 6 * .88, "rgba(" + rgb + "," + rand() * .72 + ")");
  }
  c.restore();

  c.restore();
}

// Positions mark the middle of each flight. Positive local x points up
// the tail, so the head travels along negative x, even as it fades out.
const METEOR_PATHS = [
  [-.32, .21, 176, 1.5], [.21, .34, 125, .76], [-.12, .41, 81, .43],
  [.34, .07, 72, .55], [-.28, .31, 68, .42], [.07, .23, 137, .62],
  [-.4, .02, 98, .55], [.36, .42, 58, .48], [-.32, .44, 92, .62],
  [.28, .18, 75, .42], [.04, .46, 52, .35], [-.18, .12, 67, .36]
];

function meteorFlight(size, progress) {
  const depth = size / 1.5;
  return {
    offset: (.5 - progress) * (24 + 215 * depth ** 1.5),
    opacity: skyEase(progress / .22) * skyEase((1 - progress) / .48),
    trail: .25 + .75 * skyEase(progress / .4)
  };
}

class MeteorShower {
  flights = [];

  update(now, visible, reduced) {
    this.active = false;
    const frames = [];
    for (const [i, path] of METEOR_PATHS.entries()) {
      const size = path[3];
      let flight = this.flights[i];
      if (reduced) {
        this.flights[i] = visible ? {visible, progress: .5, end: now} : null;
        if (visible) frames.push({path, ...meteorFlight(size, .5)});
        continue;
      }
      if (!flight && !visible) continue;
      if (flight?.visible !== visible) {
        // Hold at the midpoint until the displayed time leaves the shower.
        // An interrupted entrance continues from the last visible position.
        const from = flight?.progress ?? 0;
        if (!visible && !from) {
          this.flights[i] = null;
          continue;
        }
        const delay = visible && !flight ? (i * 1297 % 1700) : 0;
        const start = now + delay;
        const duration = 950 - size * 180 + (i * 137 % 215);
        const opacity = flight?.opacity ?? meteorFlight(size, from).opacity;
        flight = this.flights[i] = {visible, from, start, end: start + duration, progress: from, opacity, initial: opacity};
      }
      if (now >= flight.end) {
        if (!visible) {
          this.flights[i] = null;
          continue;
        }
        flight.progress = .5;
        flight.opacity = 1;
      } else {
        this.active = true;
        const f = skyEase((now - flight.start) / (flight.end - flight.start));
        flight.progress = flight.from + ((visible ? .5 : 1) - flight.from) * f;
        flight.opacity = visible ? flight.initial + (1 - flight.initial) * skyEase(f * 2)
          : flight.initial * (1 - f);
      }
      if (flight.progress > 0) frames.push({path, ...meteorFlight(size, flight.progress), opacity: flight.opacity});
    }
    return frames;
  }

  draw(c, frames, width, height, rotation, glow, dot) {
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const rgb = "177,134,255";
    for (const {path: [x, y, extent, size], offset, opacity, trail} of frames) {
      const length = extent * trail;
      c.save();
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = opacity;
      c.translate(width * (x * cos - y * sin), height * (x * sin + y * cos));
      c.rotate(rotation - .65);
      c.translate(offset, 0);
      const g = c.createLinearGradient(0, 0, length, 0);
      g.addColorStop(0, "#fff");
      g.addColorStop(.18, "rgb(" + rgb + ")");
      g.addColorStop(1, "rgba(" + rgb + ",0)");
      c.fillStyle = g;
      c.shadowBlur = 6;
      c.shadowColor = "rgb(" + rgb + ")";
      c.beginPath();
      c.moveTo(-6 * size, 0);
      c.lineTo(6 * size, -size);
      c.lineTo(length, 0);
      c.lineTo(6 * size, size);
      c.fill();
      c.shadowBlur = 0;
      glow(4, 0, 17 * size, rgb, .52);
      if (size > 1) {
        // Stable dust positions keep the wake from flickering between frames.
        let seed = 37;
        const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        for (let j = 0; j < 145; j++) {
          const f = rand();
          dot(f * length, (rand() - .5) * rand() * 14, rand() * .8, "rgba(" + rgb + "," + .63 * (1 - f) + ")");
        }
      }
      c.restore();
    }
  }
}

// Sample continuous cloud cover around the clock. Smooth the boundaries of
// adjacent hours together so a long cloudy spell forms one connected bank.
function cloudCoverage(layers) {
  const cover = new Float32Array(1440),
    storm = new Float32Array(1440);
  const shapes = new Map();
  function weights(shape) {
    if (!shapes.has(shape)) shapes.set(shape, new Float32Array(1440));
    return shapes.get(shape);
  }
  for (const [start, end, amount, dark, shape] of layers.clouds) {
    if (shape) weights(shape).fill(amount, start, end);
    cover.fill(amount, start, end);
    if (dark) storm.fill(amount, start, end);
  }
  for (const [start, end] of layers.snow) {
    for (let m = start; m < end; m++) {
      if (cover[m] < .7) weights("mist")[m] += .7 - cover[m];
      cover[m] = Math.max(cover[m], 0.7);
    }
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
  for (const values of shapes.values()) smooth(values);
  return { cover, storm, shapes };
}

// Crossfade cached weather textures. On a second change during a fade,
// start from the visible blend so rapid time travel does not flash.
class WeatherFade {
  constructor(duration = 1500, isolated = false) {
    this.duration = duration;
    this.isolated = isolated;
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
    this.progress = reduced || this.start == null ? 1 : skyEase((now - this.start) / this.duration);
    if (this.progress === 1) {
      this.previous = null;
      this.blending = false;
      this.tint = target;
      return;
    }
    const a = this.fromTint[3] * (1 - this.progress),
      b = target[3] * this.progress;
    const channel = (i) => (a * this.fromTint[i] + b * target[i]) / (a + b);
    const storm = (1 - this.progress) * (this.fromTint[4] || 0) + this.progress * (target[4] || 0);
    this.tint = a + b ? [channel(0), channel(1), channel(2), a + b, storm] : SKY_TINT.clear;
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

  draw(c, x, y, width, height, opacity = 1) {
    c.save();
    if (this.previous) {
      c.globalAlpha = opacity * (1 - this.progress);
      c.drawImage(this.previous, x, y, width, height);
    }
    if (this.image) {
      // On a transparent layer, add premultiplied colours so unchanged
      // sectors keep their original opacity throughout the transition.
      if (this.isolated && this.previous) c.globalCompositeOperation = "lighter";
      c.globalAlpha = opacity * (this.blending ? this.progress : 1);
      c.drawImage(this.image, x, y, width, height);
    }
    c.restore();
  }
}

// Fixed noise coordinates keep the same cloud scale in portrait and landscape.
const cloudNoise = (() => {
  const values = new Float32Array(65536);
  let seed = 831;
  for (let i = 0; i < values.length; i++) {
    seed = seed * 16807 % 2147483647;
    values[i] = seed / 2147483647;
  }
  return (x, y) => {
    const u = Math.floor(x), v = Math.floor(y), k = u + 256 * v;
    const a = skyEase(x - u), b = skyEase(y - v);
    return (1-b) * ((1-a)*values[k & 65535] + a*values[(k+1) & 65535]) +
      b * ((1-a)*values[(k+256) & 65535] + a*values[(k+257) & 65535]);
  };
})();

function cloudField(x, y) {
  // Keep only broad forms. Finer octaves turn into grain on small screens.
  let sum = 0;
  for (let w = .64; w > .09; w *= .45) {
    sum += w * cloudNoise(x, y);
    [x,y] = [1.65*x - 1.24*y + 15, 1.24*x + 1.65*y - 7];
  }
  return sum;
}

function cloudPixel(data, i, style, x, y, d, cover, live = false) {
  const u = x/130 + 4.7, v = y/130 + 3.2;
  const n = cloudField(u, v);
  const edge = skyEase((d - 63) / 210);
  let tone = .72, warm = 0, opacity;
  if (style === "gold" || style === "silver") {
    // Erode the silhouette and sample density towards the light for self-shadow.
    const density = n + .16 * cloudNoise(u*.55, v*.55) - .51;
    const sun = cloudField(u + .19, v - .13);
    const light = skyEase(.55 + (n - sun)*2.35 - density*1.15);
    const rim = Math.exp(-95*density*density);
    tone = .14 + .78*light + .26*rim;
    // Live colours come from the moving Sun, including at sunrise and sunset.
    warm = live ? 0 : style === "gold" ? .32 + .65*light : .06;
    if (style === "silver") tone += .24 * rim;
    opacity = skyEase((density + .085)/.19);
  } else if (style === "front") {
    const depth = .47*x - y - 80 + (n-.52)*240;
    opacity = skyEase((depth+25)/55);
    warm = Math.exp(-Math.abs(depth)/29);
    tone = .02 + warm + .28*n;
    if (live) {
      opacity = .55 + .45 * opacity;
      warm = 0;
    }
  } else if (style === "veil") {
    opacity = .86 * skyEase((cloudField(u*.52, v*.52)-.26)*2.4);
    tone = .92;
  } else if (style === "broken") {
    opacity = skyEase((n-.43)*5);
    tone = .46 + n*.44;
  } else if (style === "cells") {
    // Broad overlapping banks with soft gaps and shaded undersides.
    const bank = cloudField(u * .93 + 2.1, v * 1.22 - .8);
    const shape = .64 * bank + .36 * n;
    opacity = skyEase((shape - .32) / .42);
    tone = .4 + .42 * shape + .26 * (n - bank);
  } else if (style === "mist") {
    tone = .37 + n*.38;
    opacity = .62 + .35*n;
  } else {
    tone = .36 + n * .38;
    opacity = skyEase((n-.27)*3);
  }
  data[i] = 46 + 189*tone + warm*76;
  data[i+1] = 65 + 175*tone + warm*28;
  data[i+2] = 99 + 155*tone - warm*57;
  data[i+3] = 255*opacity*edge*cover;
}

function CloudLayer() {
  // Clip the drift to the viewport so it cannot change mobile page dimensions.
  const viewport = document.createElement("div");
  viewport.className = "cloud-viewport";
  document.body.append(viewport);
  let current, lightKey, fade = new WeatherFade(420, true);
  let endpoints = new Map();
  // Cache each shape at the current resolution. Only the hourly mix changes
  // when the time marker passes an hour.
  const textures = new Map();
  let textureSize;
  function texture(shape, width, height) {
    const size = width + "/" + height;
    if (size !== textureSize) {
      textures.clear();
      textureSize = size;
    }
    if (textures.has(shape)) return textures.get(shape);
    const pixels = new Uint8ClampedArray(width * height * 4);
    const unit = SKY_SIZE / Math.min(width, height);
    for (let row = 0; row < height; row++) {
      const y = (row - height / 2) * unit;
      for (let col = 0; col < width; col++) {
        const x = (col - width / 2) * unit;
        cloudPixel(pixels, (row * width + col) * 4, shape, x, y, Math.hypot(x, y), 1, true);
      }
    }
    textures.set(shape, pixels);
    return pixels;
  }
  // Reuse the unlit texture during playback. Source-atop keeps the gaps clear.
  function illuminate(angle, {intensity, rose, uvGlow = 0}, style) {
    const strength = {gold: .32, silver: .38, broken: .85, veil: .72, cells: .94, mist: .65,
      sunset: .95, front: 0}[style] ?? .72;
    const alpha = intensity * (strength + (1 - strength) * rose);
    const size = Math.min(current.width, current.height) / SKY_SIZE;
    const x = current.width / 2 + 165 * size * Math.cos(angle);
    const y = current.height / 2 + 165 * size * Math.sin(angle);
    const next = alpha ? [Math.round(x), Math.round(y), Math.round(alpha * 255), Math.round(rose * 255), Math.round(uvGlow * 255)].join("/") : "off";
    if (next === lightKey && fade.progress === 1) return;
    lightKey = fade.progress === 1 ? next : null;
    const ctx = current.getContext("2d");
    ctx.clearRect(0, 0, current.width, current.height);
    fade.draw(ctx, 0, 0, current.width, current.height);
    if (!alpha) return;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, (345 + rose * 300) * size);
    // The yellow core stays near the Sun. Only low sunlight colours the outer clouds pink.
    const mix = (day, twilight) => day + (twilight - day) * rose;
    glow.addColorStop(0, "#fff3ab");
    glow.addColorStop(.24, `rgba(255,${mix(232,141)},${mix(161,97)},.93)`);
    glow.addColorStop(.55, `rgba(255,${mix(244,72)},${mix(201,139)},${mix(.35,.96)})`);
    glow.addColorStop(.8, `rgba(235,${mix(237,65)},${mix(224,152)},${rose * .58})`);
    glow.addColorStop(1, "rgba(235,65,152,0)");
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, current.width, current.height);
    if (uvGlow) {
      const u = x + 59 * size * Math.cos(angle), v = y + 59 * size * Math.sin(angle);
      const haze = ctx.createRadialGradient(u, v, 0, u, v, 160 * size);
      haze.addColorStop(0, "#ff9660");
      haze.addColorStop(.35, "#ff7788ac");
      haze.addColorStop(.72, "#af7ef552");
      haze.addColorStop(1, "#af7ef500");
      ctx.globalAlpha = Math.min(1, uvGlow * .92);
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, current.width, current.height);
    }
    ctx.restore();
  }
  this.hide = () => {
    viewport.replaceChildren();
    current = lightKey = null;
    endpoints.clear();
    fade = new WeatherFade(420, true);
    this.active = false;
  };

  this.update = (width, height, layers, rotation, style, debug, angle, sunlight, reduced, start, fraction) => {
    const keyFor = data => data.clouds.length || data.snow.length ?
      JSON.stringify([width, height, Math.round(rotation * 100), data.clouds, data.snow, style, debug]) : null;
    const key = keyFor(layers);
    if (start) {
      // Scrubbing must produce the same image at the same time, in either
      // direction. Reuse the shared boundary texture when crossing an hour.
      const next = new Map();
      const endpoint = (id, data) => {
        if (!id) return null;
        const image = next.get(id) || endpoints.get(id) || render(width, height, data, rotation, style, debug);
        next.set(id, image);
        return image;
      };
      const before = endpoint(keyFor(start), start);
      const after = endpoint(key, layers);
      endpoints = next;
      if (fade.previous !== before || fade.image !== after || fade.progress !== fraction) lightKey = null;
      fade.previous = before;
      fade.image = after;
      fade.progress = fraction;
      fade.blending = true;
      fade.key = undefined;
      this.active = false;
    } else {
      if (endpoints.size) {
        endpoints.clear();
        fade = new WeatherFade(420, true);
      }
      if (fade.key !== key) lightKey = null;
      fade.update(key, () => key ? render(width, height, layers, rotation, style, debug) : null,
        SKY_TINT.clear, performance.now(), reduced || !!debug);
      this.active = fade.progress < 1;
    }
    const source = fade.image || fade.previous;
    if (!source) {
      if (current) this.hide();
      return;
    }
    // Keep the same drift animation when the forecast changes.
    if (!current) {
      current = document.createElement("canvas");
      current.className = "cloud-cover";
      current.setAttribute("aria-hidden", "true");
      viewport.replaceChildren(current);
    }
    if (current.width !== source.width || current.height !== source.height) {
      current.width = source.width;
      current.height = source.height;
      lightKey = null;
    }
    current.style.width = width + "px";
    current.style.height = height + "px";
    illuminate(angle, sunlight, style);
  };

  function render(width, height, layers, rotation, style, debug) {
    const canvas = document.createElement("canvas");
    const live = layers.clouds.some(layer => layer[4]) || (!debug && layers.snow.length);
    const scale = (style ? 900 : live ? 480 : 300) / Math.max(width, height);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(canvas.width, canvas.height);
    const { cover, storm, shapes } = cloudCoverage(layers);
    const mix = live ? Array.from(shapes, ([shape, weight]) => ({
      weight, pixels: texture(shape, canvas.width, canvas.height)
    })) : null;
    const unit = SKY_SIZE / Math.min(canvas.width, canvas.height);
    for (let row = 0; row < canvas.height; row++) {
      const y = (row - canvas.height / 2) * unit;
      for (let col = 0; col < canvas.width; col++) {
        const x = (col - canvas.width / 2) * unit;
        const angle = Math.atan2(y, x) - rotation - Math.PI / 2;
        const minute = Math.floor(((angle * 720) / Math.PI + 2880) % 1440);
        const density = cover[minute];
        if (density < 0.001) continue;
        const dark = storm[minute] / density;
        const i = (row * canvas.width + col) * 4;
        if (mix) {
          // Blend premultiplied colours to avoid seams where shapes meet.
          let red = 0, green = 0, blue = 0, alpha = 0;
          for (const {pixels, weight} of mix) {
            const contribution = weight[minute] * pixels[i+3];
            if (contribution <= 0) continue;
            red += pixels[i] * contribution;
            green += pixels[i+1] * contribution;
            blue += pixels[i+2] * contribution;
            alpha += contribution;
          }
          if (alpha > 0) {
            image.data[i] = red / alpha + 34 * dark;
            image.data[i+1] = green / alpha - 24 * dark;
            image.data[i+2] = blue / alpha + 72 * dark;
            image.data[i+3] = alpha;
          }
          continue;
        }
        const d = Math.hypot(x, y);
        if (style) {
          cloudPixel(image.data, (row * canvas.width + col) * 4, style, x, y, d, density);
          continue;
        }
        const warp = y + 27 * Math.sin(x / 80 + y / 102) + 16 * Math.sin(x / 51 - y / 83);
        const folds =
          0.48 +
          0.16 * Math.sin(warp / 31 + x / 97) +
          0.12 * Math.cos(x / 53 - warp / 48) +
          0.08 * Math.sin(warp / 18 - x / 40) +
          0.045 * Math.cos(x / 22 + warp / 13);
        image.data[i] = 192 - 24 * dark;
        image.data[i + 1] = 216 - 113 * dark;
        image.data[i + 2] = 240 + 15 * dark;
        image.data[i + 3] = 215 * density * folds * skyEase((d - 95) / 172);
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
}
