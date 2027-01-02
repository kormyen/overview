"use strict";

// Leave room outside the hour marks for the wave contour.
const SKY_SIZE = 550;
// The clock uses the original inner track. The map uses the outer rim.
const SKY_TRACK_RADIUS = 145;
const MAP_TRACK_RADIUS = 228;
// Rotate the dial 90° counter-clockwise: noon on the left, midnight on the right.
const SKY_DIAL_TURN = -Math.PI / 2;

function readViewMode(storage) {
  try {
    return (storage || localStorage).getItem("settingViewMode") === "map" ? "map" : "clock";
  } catch {
    return "clock";
  }
}

function writeViewMode(mode, storage) {
  const next = mode === "map" ? "map" : "clock";
  (storage || localStorage).setItem("settingViewMode", next);
  return next;
}

function skyTrackRadius(mode = readViewMode()) {
  return mode === "clock" ? SKY_TRACK_RADIUS : MAP_TRACK_RADIUS;
}

function skyDialTurn(mode = readViewMode()) {
  return mode === "clock" ? 0 : SKY_DIAL_TURN;
}

const TRAVEL_FADE_MS = 90;

// Reuse a soft streak instead of blurring every drop on every frame.
let glintTexture;
function rainGlint() {
  if (glintTexture) return glintTexture;
  const image = document.createElement("canvas");
  image.width = 192;
  image.height = 32;
  const c = image.getContext("2d");
  const gradient = c.createLinearGradient(0, 0, image.width, 0);
  gradient.addColorStop(0, "#f0fbff00");
  gradient.addColorStop(.14, "#ffffff");
  gradient.addColorStop(.55, "#a8d9ff8a");
  gradient.addColorStop(1, "#9cdcff00");
  c.fillStyle = gradient;
  c.shadowBlur = 7;
  c.shadowColor = "#91dcff";
  c.fillRect(0, 15, image.width, 2);
  return glintTexture = image;
}

// Snowfall is in cm/h. This controls the appearance only.
function blowingSnow(rate) {
  return skyEase((rate - 1) / 2.5);
}

// Each particle stays in its forecast sector and fades at both ends.
function fallPhase(seed, seconds, speed, distance) {
  const f = (seed + seconds * speed / distance) % 1;
  return {position: 1 - f, opacity: skyEase(f / .12) * skyEase((1 - f) / .21)};
}

// Four of five strikes favour an edge. Alternate which end sends a
// strike into the storm, without placing any tips outside forecast hours.
function lightningMinute(start, end, side, cycle, phase = start) {
  const span = end - start;
  const slot = (cycle + 2 * side) % 5;
  const f = ((cycle + 1) * .618034 + side * .37 + phase * .013) % 1;
  if (slot === 4) return start + span * (.25 + .5 * f);
  const inset = slot === 0 ? 0 : Math.min(19, span * .2) * f;
  return side ? end - inset : start + inset;
}

// A weaker return stroke follows the
// same channel on some passes. Only the local cloud bank lights up.
function lightningPulse(t, echo = 0) {
  const pulse = age => skyEase(age / .09) * Math.exp(-Math.max(0, age - .09) * 5.5);
  return pulse(t) + echo * pulse(t - .32);
}

function lightningChannel(seed, tip, angle, edgeR) {
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  random(); // Mix adjacent forecast minutes before choosing the entry angle.
  const lean = (random() - .5) * .43;
  const radius = edgeR(angle + lean) + 36;
  const length = radius * Math.cos(lean) - tip;
  const offset = radius * Math.sin(lean);
  const count = Math.ceil(length / 6);
  const trunk = [[0, 0]], forks = [];
  let bend = 0, drift = 0;
  for (let i = 1; i < count; i++) {
    const f = (i + random() * .6 - .3) / count;
    if (i % 4 === 1) drift = .62 * drift + (random() - .5) * 21;
    bend = .72 * bend + .28 * drift + (random() - .5) * 10;
    trunk.push([length * f, offset * f + bend * Math.sin(Math.PI * f) ** .5]);
  }
  trunk.push([length, offset]);
  const twigs = [];
  for (let i = 0; i < Math.min(7, 3 + length / 78); i++) {
    let [x, y] = trunk[Math.floor(count * (.36 + .55 * random()))];
    const branch = [[x, y]];
    const side = random() < .5 ? -1 : 1;
    const span = Math.min(x * .8, 21 + 42 * random());
    for (let j = 0; j < 6; j++) {
      x -= span / 6;
      y += side * (1 + span * .085) + (random() - .5) * 11;
      branch.push([x, y]);
    }
    forks.push(branch);
    if (random() < .65) {
      let [tx, ty] = branch[2 + Math.floor(random() * 2)];
      const twig = [[tx, ty]];
      for (let j = 0; j < 4; j++) {
        tx -= span * (.06 + .12 * random());
        ty -= side * (random() - .25) * 7;
        twig.push([tx, ty]);
      }
      twigs.push(twig);
    }
  }
  return {trunk, forks, twigs, length, offset, width: 2.4 + random(), echo: random() < .6 ? .54 : 0};
}

// Points run from the narrow tip towards the source. Offset both sides
// along the local normal so even steep segments taper to a single point.
function lightningOutline(points, width) {
  return points.map(([x, y], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)];
    const [bx, by] = points[Math.min(i + 1, points.length - 1)];
    const f = i / (points.length - 1);
    const half = width * .5 * f ** .65 * (1 + .12 * Math.sin(i * 2.3));
    const scale = half / (Math.hypot(bx - ax, by - ay) || 1);
    return [x, y, (ay - by) * scale, (bx - ax) * scale];
  });
}

// Sample a fixed grid on the dial. Clipping one hour must not reseed
// later hours or redistribute the particles that remain in view.
function* weatherSamples(begin, end, density, salt) {
  for (let i = Math.floor(begin * density); i < end * density; i++) {
    let state = (salt + i * 104729) % 2147483647;
    const rand = () => (state = state * 16807 % 2147483647) / 2147483647;
    const minute = (i + .08 + .84 * rand()) / density;
    if (minute >= begin && minute < end) yield {minute, rand, i};
  }
}

// Extend weather to the screen edges and fade independently of the clock rim.
function weatherCanvas(width, height, a, layers, kind, rotation, moving = false, auroraNight = null, level = 0, art = null, separate = false, phases = []) {
  const layer = document.createElement("canvas"),
    scale = Math.min(1.8, 1800 / Math.max(width, height)) * (level >= 2 ? .8 : 1);
  layer.width = Math.round(width * scale);
  layer.height = Math.round(height * scale);
  let c = layer.getContext("2d");
  const pi = Math.PI;
  const animated = moving || separate;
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

  // Cache the expensive fog and star field independently of the
  // precipitation. WeatherFade can still snapshot the last painted frame.
  let backdrop;
  if (animated && (layers.fog.length || kind === "meteors")) {
    backdrop = weatherCanvas(width, height, a, {fog: layers.fog, rain: [], snow: [], storms: [], rainbows: []}, kind === "aurora" ? "fog" : kind, rotation, false, null, level);
  }
  const aurora = kind === "aurora" ? new Aurora(width, height, rotation, auroraNight ?? [1080, 720]) : null;
  const whiteout = kind === "particles" ? [] : layers.snow.filter(([, , rate]) => rate > 1);
  function paint(seconds, quality, cost) {
    if (animated) {
      if (!separate) c.clearRect(-width / 2 - 1, -height / 2 - 1, width + 2, height + 2);
      if (backdrop) {
        c.save();
        if (kind !== "meteors") {
          c.translate(width * .025 * Math.sin(seconds * .19), height * .014 * Math.sin(seconds * .31));
          c.scale(1.07, 1.07 + .015 * Math.sin(seconds * .38));
          c.globalAlpha = .9 + .1 * Math.sin(seconds * .52);
        }
        c.drawImage(backdrop, -width / 2, -height / 2, width, height);
        c.restore();
      }
    }
    for (const [lo, end, rate] of whiteout) {
      const strength = blowingSnow(rate);
      for (let m = Math.ceil((lo - 10) / 20) * 20 + 10; m < end; m += 20) {
        const u = a(m), r = edgeR(u);
        const gust = .85 + .15 * Math.sin(seconds * 1.7 + m * .04);
        glow(r * .89 * Math.cos(u), r * .89 * Math.sin(u), r * .52, "220,239,255", .24 * strength * gust);
      }
    }
    aurora?.draw(c, seconds);
    precipitation(seconds, quality, cost);
    if (!animated) atmosphere();
  }

  function edgeR(u) {
    return Math.min(width / Math.abs(Math.cos(u)), height / Math.abs(Math.sin(u))) / 2;
  }
  const strikes = layers.storms.flatMap(([start, end], index) => [start, end].map((minute, side) => {
    const tip = 181;
    // A moving window can trim either edge. Keep the pulse clock and
    // channel independent of the clipped minute.
    const phase = phases[index] ?? start;
    const period = 3.25 + (phase % 11) * .08;
    const strength = skyEase((end - start) / 5);
    let previous, channel, angle, spine, branches;
    return seconds => {
      const time = seconds + phase * .137 + side * period * .5;
      const cycle = animated ? Math.floor(time / period) : 0;
      const age = time - cycle * period;
      if (cycle !== previous) {
        angle = a(animated ? lightningMinute(start, end, side, cycle, phase) : minute);
        channel = lightningChannel(1 + (phase + side) * 7919 + cycle * 104729, tip, angle, edgeR);
        spine = lightningOutline(channel.trunk, channel.width);
        branches = [
          ...channel.forks.map(points => lightningOutline(points.slice().reverse(), channel.width * .44)),
          ...channel.twigs.map(points => lightningOutline(points.slice().reverse(), channel.width * .22))
        ];
        previous = cycle;
      }
      const {length, offset, echo} = channel;
      const flash = animated ? strength * lightningPulse(age, echo) : 1;
      if (flash <= .002) return;
      c.save();
      c.rotate(angle);
      c.translate(tip, 0);
      function ribbon(points, size, color) {
        c.beginPath();
        for (const [x, y, dx, dy] of points) c.lineTo(x + dx * size, y + dy * size);
        for (let i = points.length - 1; i >= 0; i--) {
          const [x, y, dx, dy] = points[i];
          c.lineTo(x - dx * size, y - dy * size);
        }
        c.fillStyle = color;
        c.fill();
      }
      // Light the entry first, then the channel. The return stroke follows
      // the main path while the smaller branches fade independently.
      c.globalAlpha = flash;
      glow(length - 36, offset, 210, "129,80,255", .65);
      glow(length - 40, offset, 92, "209,194,255", .88);
      if (animated && age < .09) {
        c.beginPath();
        c.rect(length * (1 - skyEase(age / .09)), -height - width, length + 16, 2 * (height + width));
        c.clip();
      }
      glow(length * .44, offset * .44, 78, "151,119,255", .43);
      glow(0, 0, 22, "174,139,255", .52);
      c.globalAlpha = animated ? strength * lightningPulse(age) ** 1.4 : 1;
      for (const branch of branches) {
        ribbon(branch, 3, "#937aff50");
        ribbon(branch, 1, "#ebeaff");
      }
      c.globalAlpha = flash;
      c.shadowColor = "#9372ff";
      c.shadowBlur = 13 * scale;
      ribbon(spine, 6, "#924aff42");
      ribbon(spine, 2.4, "#bba1ffac");
      c.shadowBlur = 0;
      ribbon(spine, 1, "#ffffff");
      c.restore();
    };
  }));

  const drops = [], flakes = [];
  function prepareParticles() {
    let pass = 0;
    for (const [lo, end, amount] of layers.rain) {
      const f = Math.min(1, Math.log1p(amount) / Math.log(21));
      const density = Math.ceil(1.5 * (2 + Math.round(24 * f))) / 60;
      const salt = kind === "particles" ? 37 + pass++ * 7919 : 37;
      for (const {minute, rand, i} of weatherSamples(lo, end, density, salt)) {
        const u = a(minute);
        const distance = edgeR(u) - 165;
        const seed = rand(), depth = rand();
        const speed = (70 + 165 * f) * (.65 + .7 * depth);
        const length = 54 * (.42 + depth) * (.6 + f);
        const thickness = .65 + .45 * depth;
        const alpha = (.12 + .88 * rand() ** 1.7) * skyEase((end - lo) / 5);
        drops.push({optional: i % 3 === 2, u, distance, seed, speed, length, thickness, alpha});
      }
    }
    for (const [begin, end, amount] of layers.snow) {
      const gust = blowingSnow(amount);
      const density = 1 + Math.min(1.5, amount) + 2 * gust;
      const salt = kind === "particles" ? 113 + pass++ * 7919 : 113;
      for (const {minute, rand, i} of weatherSamples(begin, end, density, salt)) {
        const u = a(minute);
        const distance = edgeR(u) - 157;
        const seed = rand(), size = .41 + rand() ** 2 * .74;
        const speed = (10 + 17 * size) * (1 + gust * 3.8);
        const alpha = (.72 + .28 * rand()) * skyEase((end - begin) / 5);
        flakes.push({optional: i % 4 === 3, u, distance, seed, speed, size, gust, streak: gust > 0 && i % 3 !== 0, alpha});
      }
    }
  }
  // The atlas already includes the soft centre mask. Draw it after masking
  // other effects, so the original lightning and fog stay independently sized.
  const baked = art && !moving && Math.max(width, height) <= 1375 &&
    (layers.rain.length || layers.snow.length) && (separate || (!aurora && kind !== "meteors")) &&
    art.precipitation(layers);
  if (separate && baked) layer.hasParticles = true;
  if (!baked) prepareParticles();

  function precipitation(seconds, quality, cost) {
    const rainStart = cost && drops.length ? performance.now() : 0;
    for (const {optional, u, distance, seed, speed, length, thickness, alpha} of drops) {
      if (optional && quality?.rain) continue;
      const drop = animated ? fallPhase(seed, seconds, speed, distance) : {position: seed, opacity: 1};
      c.save();
      c.rotate(u);
      c.globalAlpha = drop.opacity * alpha;
      c.drawImage(rainGlint(), 170 + distance * drop.position, -8 * thickness, length, 16 * thickness);
      c.restore();
    }
    if (cost && drops.length) cost.rain = performance.now() - rainStart;
    for (const strike of strikes) strike(seconds);
    if (!flakes.length) return;
    const snowStart = cost ? performance.now() : 0;
    c.save();
    c.fillStyle = c.strokeStyle = "#f5fdff";
    for (const {optional, u, distance, seed, speed, size, gust, streak, alpha} of flakes) {
      if (optional && quality?.snow) continue;
      const flake = animated ? fallPhase(seed, seconds, speed, distance) : {position: seed, opacity: 1};
      const r = 157 + flake.position * distance;
      const drift = animated ? .018 * Math.sin(seconds * .85 + seed * 31) : 0;
      const angle = u + drift + gust * (.5 - flake.position) * .19;
      const x = r * Math.cos(angle), y = r * Math.sin(angle);
      c.globalAlpha = flake.opacity * alpha;
      c.beginPath();
      if (streak) {
        const length = gust * size * (5 + 3 * Math.sin(seconds * 2 + u * 5));
        const tilt = angle - Math.atan(.19 * gust * r / distance);
        c.moveTo(x, y);
        c.lineTo(x + length * Math.cos(tilt), y + length * Math.sin(tilt));
        c.lineWidth = size;
        c.stroke();
      } else {
        c.arc(x, y, size, 0, 2 * pi);
        c.fill();
      }
    }
    c.restore();
    if (cost) cost.snow = performance.now() - snowStart;
  }

  function atmosphere() {
    for (const [begin, end] of layers.fog) {
      for (const {minute, rand} of weatherSamples(begin, end, .55, 193)) {
        const u = a(minute);
        c.save();
        c.rotate(u);
        c.translate(134 + rand() * (edgeR(u) - 112), 0);
        c.rotate(-0.5 + rand());
        c.scale(1.45, 0.35 + rand() * 0.65);
        glow(0, 0, 42 + rand() * 76, "216,230,244", (.08 + .15 * rand()) * skyEase((end - begin) / 5));
        c.restore();
      }
    }
    if (kind === "meteors") {
      drawStarRiver(c, width, height, rotation, glow, dot);

    }
    if (kind !== "meteors" && kind !== "aurora") {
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
  }

  if (separate) {
    // The lightweight sky already clears its own canvas on every frame.
    // Composite live effects there without repainting the clock or atlas.
    layer.paintLight = (target, seconds) => {
      const local = c;
      c = target;
      paint(seconds);
      c = local;
    };
  } else if (moving) layer.paintFrame = paint;
  else paint(0);
  if (baked) {
    if (separate) for (const sector of baked) sector[3] *= skyEase((sector[1] - sector[0]) / 5);
    art.drawPrecipitation(c, baked, a);
  }
  return layer;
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

  forecast(key, render, target, now, reduced, travelling, time, event, storms, level) {
    // The dial already clips the rolling window. Keep the blend clock
    // independent of minute changes, including reverse travel.
    const elapsed = Math.abs(time - this.time);
    const rolling = !travelling && elapsed > 0 && elapsed <= 3600000 && event === this.event;
    if (key !== this.key || level !== this.level) {
      // An active storm may cross midnight or be trimmed at either end.
      const phases = storms.map(([start, end]) => {
        const match = this.storms?.findIndex(([lo, hi]) =>
          (start < hi && end > lo) || (start + 1440 < hi && end + 1440 > lo) ||
          (start < hi + 1440 && end > lo + 1440));
        return this.phases?.[match] ?? start;
      });
      this.storms = storms;
      this.phases = phases;
      if (rolling || key === this.key) {
        this.key = key;
        this.image = render(phases);
      }
    }
    this.time = time;
    this.event = event;
    this.level = level;
    this.update(key, () => render(this.phases), target, now, reduced || !!this.image?.paintLight, travelling);
  }

  update(key, render, target, now, reduced, travelling = false) {
    // During rapid jumps a new day can arrive on every frame. Advance the
    // old blend before taking its snapshot so it cannot freeze at zero.
    if (travelling && this.progress < 1) {
      this.fadeDuration = TRAVEL_FADE_MS;
      this.progress = skyEase((now - this.start) / this.fadeDuration);
    }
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
      this.fadeDuration = travelling ? TRAVEL_FADE_MS : this.duration;
      this.start = now;
    }
    this.progress = reduced || this.start == null ? 1 : skyEase((now - this.start) / this.fadeDuration);
    if (this.progress === 1) {
      this.start = null;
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
