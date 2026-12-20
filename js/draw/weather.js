"use strict";

// Leave room outside the hour marks for the wave contour.
const SKY_SIZE = 550;
const SKY_TRACK_RADIUS = 145;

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
function lightningMinute(start, end, side, cycle) {
  const span = end - start;
  const slot = (cycle + 2 * side) % 5;
  const f = ((cycle + 1) * .618034 + side * .37 + start * .013) % 1;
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

// Extend weather to the screen edges and fade independently of the clock rim.
function weatherCanvas(width, height, a, layers, kind, rotation, moving = false, auroraNight = null) {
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

  // Cache the expensive fog and star field independently of the
  // precipitation. WeatherFade can still snapshot the last painted frame.
  let backdrop;
  if (moving && (layers.fog.length || kind === "meteors")) {
    backdrop = weatherCanvas(width, height, a, {fog: layers.fog, rain: [], snow: [], storms: [], rainbows: []}, kind === "aurora" ? "fog" : kind, rotation);
  }
  const aurora = kind === "aurora" ? new Aurora(width, height, rotation, auroraNight ?? [1080, 720]) : null;
  const whiteout = layers.snow.filter(([, , rate]) => rate > 1);
  function paint(seconds) {
    if (moving) {
      c.clearRect(-width / 2 - 1, -height / 2 - 1, width + 2, height + 2);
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
      for (let m = lo + 10; m < end; m += 20) {
        const u = a(m), r = edgeR(u);
        const gust = .85 + .15 * Math.sin(seconds * 1.7 + m * .04);
        glow(r * .89 * Math.cos(u), r * .89 * Math.sin(u), r * .52, "220,239,255", .24 * strength * gust);
      }
    }
    aurora?.draw(c, seconds);
    precipitation(seconds);
    if (!moving) atmosphere();
  }

  let seed;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  function edgeR(u) {
    return Math.min(width / Math.abs(Math.cos(u)), height / Math.abs(Math.sin(u))) / 2;
  }
  const strikes = layers.storms.flatMap(([start, end]) => [start, end].map((minute, side) => {
    const tip = 181;
    const period = 3.25 + (start % 11) * .08;
    let previous, channel, angle, spine, branches;
    return seconds => {
      const time = seconds + start * .137 + side * period * .5;
      const cycle = moving ? Math.floor(time / period) : 0;
      const age = time - cycle * period;
      if (cycle !== previous) {
        angle = a(moving ? lightningMinute(start, end, side, cycle) : minute);
        channel = lightningChannel(1 + minute * 7919 + cycle * 104729, tip, angle, edgeR);
        spine = lightningOutline(channel.trunk, channel.width);
        branches = [
          ...channel.forks.map(points => lightningOutline(points.slice().reverse(), channel.width * .44)),
          ...channel.twigs.map(points => lightningOutline(points.slice().reverse(), channel.width * .22))
        ];
        previous = cycle;
      }
      const {length, offset, echo} = channel;
      const flash = moving ? lightningPulse(age, echo) : 1;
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
      if (moving && age < .09) {
        c.beginPath();
        c.rect(length * (1 - skyEase(age / .09)), -height - width, length + 16, 2 * (height + width));
        c.clip();
      }
      glow(length * .44, offset * .44, 78, "151,119,255", .43);
      glow(0, 0, 22, "174,139,255", .52);
      c.globalAlpha = moving ? lightningPulse(age) ** 1.4 : 1;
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

  // Each weather layer has a fixed particle layout. Only advance the phase
  // and drift at paint time. Keep the original seed sequence across rain and snow.
  const drops = [], flakes = [];
  function prepareParticles() {
    seed = 37;
    for (const [lo, end, amount] of layers.rain) {
      const span = end - lo;
      const f = Math.min(1, Math.log1p(amount) / Math.log(21)),
        count = Math.ceil(1.5 * Math.ceil(((2 + Math.round(24 * f)) * span) / 60));
      for (let j = 0; j < count; j++) {
        const u = a(lo + span * (j + .08 + .84 * rand()) / count);
        const distance = edgeR(u) - 165;
        const seed = rand(), depth = rand();
        const speed = (70 + 165 * f) * (.65 + .7 * depth);
        const length = 54 * (.42 + depth) * (.6 + f);
        const thickness = .65 + .45 * depth;
        drops.push({u, distance, seed, speed, length, thickness, alpha: .12 + .88 * rand() ** 1.7});
      }
    }
    for (const [begin, end, amount] of layers.snow) {
      const gust = blowingSnow(amount);
      const count = Math.ceil((end - begin) * (1 + Math.min(1.5, amount) + 2 * gust));
      for (let j = 0; j < count; j++) {
        const u = a(begin + rand() * (end - begin));
        const distance = edgeR(u) - 157;
        const seed = rand(), size = .41 + rand() ** 2 * .74;
        const speed = (10 + 17 * size) * (1 + gust * 3.8);
        flakes.push({u, distance, seed, speed, size, gust, streak: gust > 0 && j % 3 !== 0,
          alpha: .72 + .28 * rand()});
      }
    }
  }
  prepareParticles();

  function precipitation(seconds) {
    for (const {u, distance, seed, speed, length, thickness, alpha} of drops) {
      const drop = moving ? fallPhase(seed, seconds, speed, distance) : {position: seed, opacity: 1};
      c.save();
      c.rotate(u);
      c.globalAlpha = drop.opacity * alpha;
      c.drawImage(rainGlint(), 170 + distance * drop.position, -8 * thickness, length, 16 * thickness);
      c.restore();
    }
    for (const strike of strikes) strike(seconds);
    if (!flakes.length) return;
    c.save();
    c.fillStyle = c.strokeStyle = "#f5fdff";
    for (const {u, distance, seed, speed, size, gust, streak, alpha} of flakes) {
      const flake = moving ? fallPhase(seed, seconds, speed, distance) : {position: seed, opacity: 1};
      const r = 157 + flake.position * distance;
      const drift = moving ? .018 * Math.sin(seconds * .85 + seed * 31) : 0;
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
  }

  function atmosphere() {
    seed = 113;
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

  if (moving) layer.paintFrame = paint;
  else paint(0);
  return layer;
}

// Keep the same opening and closing motion during quick scrubs. The
// forecast controls the target. A full fold takes at least 420 ms.
const TRAVEL_FADE_MS = 90;

class RainbowFold {
  amount = 0;
  last = null;

  update(target, now, moving, travelling = false) {
    if (target >= this.amount) this.quickExit = false;
    else if (travelling) this.quickExit = true;
    const duration = this.quickExit ? TRAVEL_FADE_MS : 420;
    const step = this.last == null ? 0 : Math.min(1, (now - this.last) / duration);
    this.last = now;
    this.amount = moving ? Math.max(this.amount - step, Math.min(this.amount + step, target)) : target;
    return this.amount;
  }
}

// Draw separately so the time marker can fade each rainbow independently
// without invalidating the cached forecast or waiting for a weather crossfade.
let rainbowLayer;
function drawRainbow(target, width, height, angle, opacity, seconds, glow, dot, opening = 1) {
  if (opacity <= 0) return;
  const reach = Math.min(width / Math.abs(Math.cos(angle)), height / Math.abs(Math.sin(angle))) / 2 - SKY_TRACK_RADIUS;
  if (reach <= 0) return;
  // Apply one fade to the combined bands, bloom and sparkles. Keep the
  // mask off the main canvas so it cannot erase the sky or tide.
  rainbowLayer ??= document.createElement("canvas");
  const c = rainbowLayer.getContext("2d");
  const scale = Math.min(2, 1536 / (reach + 42));
  const w = Math.ceil((reach + 42) * scale / 64) * 64;
  if (rainbowLayer.width !== w) rainbowLayer.width = w;
  if (rainbowLayer.height !== 960) rainbowLayer.height = 960;
  c.clearRect(0, 0, w, 960);
  c.save();
  c.translate(42 * scale, 480);
  c.scale(scale, scale);
  const pi = Math.PI;
  // Start the spectrum just behind the rim. Its axis stays on the event minute.
  const colors = ["174,103,255", "52,126,255", "25,246,255", "84,255,172", "255,249,94", "255,171,64", "255,80,126"];
  const spread = Math.min(1, 190 / reach);
  const core = .25;
  const length = 480;
  // Shift the inner colour bands while keeping the rainbow centred on its time.
  const shimmer = seconds != null ? .28 * Math.sin(seconds * .83 + angle) : 0;
  const bandAngle = (i, half) => (i - 3 + shimmer) * half / 4.6;
  for (const [width, alpha] of [[1.02, .44], [.58, .64], [.36, .86], [core, 1]]) {
    const spectrum = c.createConicGradient(-pi, -14, 0);
    const half = Math.atan(width * spread) / (2 * pi);
    spectrum.addColorStop(.5 - half, `rgba(${colors[0]},0)`);
    colors.forEach((color, i) => spectrum.addColorStop(.5 + bandAngle(i, half), `rgb(${color})`));
    spectrum.addColorStop(.5 + half, `rgba(${colors.at(-1)},0)`);
    c.fillStyle = spectrum;
    c.globalAlpha = opacity * alpha * (1 - Math.abs(shimmer) * .32);
    c.fillRect(0, -length / 2, reach, length);
  }
  c.globalAlpha = opacity;
  c.globalCompositeOperation = "screen";
  // Cool reflected light runs alongside the spectrum without obscuring it.
  const halo = Math.min(190, reach);
  for (const f of [.3, .56, .82, 1]) {
    const radius = halo * f;
    glow(reach * f, -radius * .26, radius * .9, "38,97,255", .58, c);
    glow(reach * f, -radius * .095, radius * .45, "66,228,255", .52, c);
    glow(reach * f, radius * .14, radius * .52, "255,159,104", .29, c);
  }
  glow(reach * .8, halo * .21, halo * .56, "255,114,69", .52, c);
  // Stable positions with independent pulses keep the facets from flickering.
  const time = seconds ?? 0;
  // Add a narrow luminous centre and a wider halo, both tapered at the dial.
  const bloom = c.createConicGradient(-pi, -14, 0);
  for (const [offset, color] of [
    [-.64, "#433aff00"], [-.25, "#534fff70"], [-.1, "#13bfffbd"],
    [0, "#d9ffffd9"], [.095, "#ffed89a6"], [.22, "#ff567b63"], [.62, "#ff528000"]
  ]) bloom.addColorStop(.5 + Math.atan(offset * spread) / (2 * pi), color);
  c.globalAlpha = opacity * (.94 + .06 * Math.sin(time * .89));
  c.fillStyle = bloom;
  c.fillRect(0, -length / 2, reach, length);
  c.globalAlpha = opacity;
  const sweep = .53 + .32 * Math.sin(time * .89);
  glow(reach * sweep, 0, Math.min(70, reach * .36), "122,255,248", .38, c);
  // Keep each facet on a moving stop of the core gradient.
  const facets = [2, 6, 1, 4, 0, 5];
  for (let i = 0; i < facets.length; i++) {
    const band = facets[i], color = colors[band];
    const f = .22 + .13 * i;
    const x = f * reach;
    const y = (x + 14) * Math.tan(bandAngle(band, Math.atan(core * spread)));
    const pulse = (.5 + .5 * Math.cos(time * (1.6 + .24 * (i % 6)) + i * 2.41)) ** 6;
    const brilliance = (.14 + .86 * pulse) * skyEase(f * 5);
    c.globalAlpha = opacity * brilliance;
    dot(x, y, .45 + pulse * .86, `rgb(${color})`, c);
    if (pulse < .08) continue;
    glow(x, y, 13 + 10 * pulse, color, .86, c);
    const r = (3 + i % 7) * pulse;
    c.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = k * pi / 4 - angle + .2;
      const radius = k % 2 ? .12 * r : k % 4 ? .66 * r : r;
      c.lineTo(x + radius * Math.cos(a), y + radius * Math.sin(a));
    }
    c.fillStyle = `rgb(${color})`;
    c.fill();
  }
  c.globalAlpha = opacity;
  glow(0, 0, 42, "255,241,203", .65, c);
  glow(0, 0, 14, "255,254,236", 1, c);
  dot(0, 0, 2.2, "#fffef2", c);
  const fade = c.createLinearGradient(0, 0, reach, 0);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(.45, "rgba(255,255,255,.58)");
  fade.addColorStop(.85, "rgba(255,255,255,.08)");
  fade.addColorStop(1, "transparent");
  c.globalCompositeOperation = "destination-in";
  c.globalAlpha = 1;
  c.fillStyle = fade;
  c.fillRect(-42, -480 / scale, w / scale, 960 / scale);
  c.restore();

  target.save();
  target.rotate(angle);
  target.translate(SKY_TRACK_RADIUS, 0);
  target.scale(1, .015 + .985 * skyEase(opening));
  target.globalAlpha *= .72;
  target.drawImage(rainbowLayer, -42, -480 / scale, w / scale, 960 / scale);
  target.restore();
}

// Sample each curtain across the screen. The soft field needs much less
// resolution than the dial. Reuse its buffer and interpolate on display.
function Aurora(width, height, rotation, [sunset, duration]) {
  // Centre the curtains on local solar midnight, even with a rotated dial.
  const centre = (sunset + duration / 2) * Math.PI / 720;
  rotation += centre;
  const cos = Math.abs(Math.cos(rotation)), sin = Math.abs(Math.sin(rotation));
  const span = width * cos + height * sin, rise = height * cos + width * sin;
  const canvas = document.createElement("canvas");
  const scale = 320 / Math.max(width, height);
  const w = canvas.width = Math.max(1, Math.round(width * scale));
  const h = canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d"), image = ctx.createImageData(w, h);
  const pixels = image.data;
  const layers = [
    // position, amplitude, wavelength factor, speed, width, RGB
    [.66, .085, 4.2, .41, .105, 117, 70, 255],
    [.74, .095, 4.8, -.55, .082, 27, 199, 255],
    [.81, .088, 5.6, .69, .065, 48, 255, 159],
    [.87, .067, 6.8, -.38, .05, 156, 255, 186]
  ];
  const mask = new Float32Array(w * h);
  const arc = duration * Math.PI / 720;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      mask[x + y * w] = nightMask(((x + .5) / w - .5) * span, ((y + .5) / h - .5) * rise,
        Math.PI / 2 - arc / 2, arc);
    }
  }
  this.draw = (c, seconds) => {
    const time = seconds * .62;
    pixels.fill(0);
    for (const [base, amp, freq, speed, spread, red, green, blue] of layers) {
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const phase = u * freq + time * speed;
        const centre = base + amp * (Math.sin(phase) + .34 * Math.cos(phase * 2.2 - time * .73)
          + .13 * Math.sin(phase * 4.1 + time * .38));
        const light = .32 + .33 * Math.cos(phase * 1.45 + time * .79) + .24 * Math.sin(u * 16 - time * speed);
        const peak = .13 + .63 * skyEase(light + .21);
        const depth = spread * (1 + .27 * Math.cos(phase * 2.8));
        for (let y = 0; y < h; y++) {
          const delta = y / h - centre;
          const d = delta / (delta < 0 ? depth : depth * .29);
          if (Math.abs(d) > 3) continue;
          const k = peak * (.68 * Math.exp(-d*d) + .32 * Math.exp(-d*d*15));
          const i = (x + y * w) * 4;
          pixels[i] += red * k;
          pixels[i+1] += green * k;
          pixels[i+2] += blue * k;
        }
      }
    }
    // Convert the accumulated light to straight alpha for the weather canvas.
    for (let i = 0; i < pixels.length; i += 4) {
      const a = Math.max(pixels[i], pixels[i+1], pixels[i+2]);
      pixels[i+3] = a * mask[i / 4];
      if (a) for (let j = i; j < i + 3; j++) pixels[j] *= 255 / a;
    }
    ctx.putImageData(image, 0, 0);
    c.save();
    c.globalCompositeOperation = "screen";
    c.rotate(rotation);
    c.drawImage(canvas, -span / 2, -rise / 2, span, rise);
    c.restore();
  };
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

const METEOR_SPEED = .65;
class MeteorShower {
  flights = [];

  update(now, visible, reduced, continuous = false, travelling = false) {
    this.active = false;
    if (!continuous || reduced || !visible) this.started = null;
    else this.started ??= now;
    const frames = [];
    for (const [i, path] of METEOR_PATHS.entries()) {
      const size = path[3];
      let flight = this.flights[i];
      if (reduced) {
        this.flights[i] = visible ? {visible, progress: .5, end: now} : null;
        if (visible) frames.push({path, ...meteorFlight(size, .5)});
        continue;
      }
      if (continuous && visible) {
        // Stagger the passes and move each new trail to a nearby path.
        const duration = 2050 - 610 * size;
        const period = duration + 1300 + (i * 971 % 2900);
        const elapsed = (now - this.started) * METEOR_SPEED + i * 1297;
        const cycle = Math.floor(elapsed / period);
        const progress = (elapsed % period) / duration;
        this.active = true;
        if (progress >= 1) {
          this.flights[i] = null;
          continue;
        }
        const position = [path[0] + .055 * Math.sin(cycle * 5 + i),
          path[1] + .04 * Math.cos(cycle * 7 + i), path[2], size];
        const frame = meteorFlight(size, progress);
        frame.opacity *= skyEase((now - this.started) / 520);
        this.flights[i] = {visible, progress, opacity: frame.opacity, position, end: now};
        frames.push({path: position, ...frame});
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
        const duration = (950 - size * 180 + (i * 137 % 215)) / METEOR_SPEED;
        const opacity = flight?.opacity ?? meteorFlight(size, from).opacity;
        flight = this.flights[i] = {visible, position: flight?.position, from, start, end: start + duration, progress: from, opacity, initial: opacity};
      }
      if (travelling && !visible && flight.end > now + TRAVEL_FADE_MS) {
        flight.from = flight.progress;
        flight.initial = flight.opacity;
        flight.start = now;
        flight.end = now + TRAVEL_FADE_MS;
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
      if (flight.progress > 0) frames.push({path: flight.position ?? path, ...meteorFlight(size, flight.progress), opacity: flight.opacity});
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

// Two moving averages give a triangular filter that wraps at midnight.
function smoothHours(values, radius = 30) {
  const tmp = new Float32Array(1440);
  for (const [src, dest] of [[values, tmp], [tmp, values]]) {
    let sum = 0;
    for (let m = -radius; m <= radius; m++) sum += src[(m + 1440) % 1440];
    for (let m = 0; m < 1440; m++) {
      dest[m] = sum / (2 * radius + 1);
      sum += src[(m + radius + 1) % 1440] - src[(m + 1440 - radius) % 1440];
    }
  }
}

function rainShade(rain) {
  const values = new Float32Array(1440);
  for (const [lo, end, rate] of rain) values.fill(.9 * rate / (rate + 3), lo, end);
  smoothHours(values, 34);
  return values;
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
  smoothHours(cover);
  smoothHours(storm);
  for (const values of shapes.values()) smoothHours(values);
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

// Advect the broad cloud body and its smaller details at different rates.
// Coordinates are in dial units. The hour mask and the Sun stay in place.
const CLOUD_MOTION = {
  // Horizontal speed, vertical speed, horizontal and vertical deformation,
  // rate of growth, and the change in density as banks form and disperse.
  gold:   [ 9, -7, 14, 26, .34, .16],
  silver: [13, -3, 18, 16, .40, .21],
  broken: [18, -2, 25, 16, .47, .26],
  veil:   [26, -3,  9,  6, .19, .07],
  front:  [10, 12, 14, 25, .39, .16],
  cells:  [ 7, -5, 24, 24, .42, .23],
  mist:   [13,  2, 19,  9, .28, .14],
  sunset: [ 8, -4, 12, 16, .26, .13]
};

function cloudPixel(data, i, style, x, y, d, cover, live = false, seconds = null) {
  const front = .47 * x - y - 80;
  let growth = 0;
  if (seconds != null) {
    const [vx, vy, bend, lift, rate, change] = CLOUD_MOTION[style] || CLOUD_MOTION.sunset;
    x -= vx * seconds;
    y -= vy * seconds;
    const time = seconds * rate;
    const billow = cloudNoise(x / 101 + time, y / 96 - time * .53) - .5;
    const shear = cloudNoise(x / 144 - time * .47, y / 119 + time + 17) - .5;
    x += 2 * bend * shear;
    y += 2 * lift * billow;
    growth = change * (billow - shear);
  }
  const u = x/130 + 4.7, v = y/130 + 3.2;
  const n = cloudField(u, v) + growth;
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
  } else if (style === "front" && live) {
    // A rain bank has a dense core and softly lit folds, in any dial sector.
    const bank = .65 * n + .35 * cloudField(u * .66 + 3, v * .84);
    const density = skyEase((bank - .22) / .56);
    opacity = .56 + .44 * density;
    tone = .65 - .39 * density + .35 * (n - bank);
  } else if (style === "front") {
    // Keep the front on screen as its leading edge rolls over itself.
    const roll = seconds == null ? 0 : 44 * Math.sin(seconds * .76 + x / 95);
    const depth = front + (n-.52)*240 + roll;
    opacity = skyEase((depth+25)/55);
    warm = Math.exp(-Math.abs(depth)/29);
    tone = .02 + warm + .28*n + growth;
  } else if (style === "veil") {
    // Thin, fast-moving sheets stretch along the flow.
    opacity = .86 * skyEase((cloudField(u*.52, v*(seconds == null ? .52 : 1.1)) + growth - .26)*2.4);
    tone = .92;
  } else if (style === "broken") {
    opacity = skyEase((n-.43)*5);
    tone = .46 + n*.44;
  } else if (style === "cells") {
    // Broad overlapping banks with soft gaps and shaded undersides.
    const bank = cloudField(u * .93 + 2.1, v * 1.22 - .8);
    const shape = .64 * (bank + growth) + .36 * n;
    opacity = skyEase((shape - .32) / .42);
    tone = .4 + .42 * shape + .26 * (n - bank);
  } else if (style === "mist") {
    // Keep overcast unbroken. Lighter and darker patches move through it.
    tone = .37 + n*.38 + 1.45 * growth;
    opacity = .62 + .35*n + growth;
  } else {
    tone = .36 + n * .38;
    opacity = skyEase((n-.27)*3);
  }
  data[i] = 46 + 189*tone + warm*76;
  data[i+1] = 65 + 175*tone + warm*28;
  data[i+2] = 99 + 155*tone - warm*57;
  data[i+3] = 255*opacity*edge*cover;
}

// Integrate the animation phase instead of scaling the absolute timestamp.
// Two simulated hours per second give 4x motion. Long jumps approach 8x.
function CloudMotion() {
  let last;
  this.seconds = 0;
  this.speed = 1;
  this.advance = (now, rate = 0) => {
    if (last == null) this.seconds = now / 1000;
    const dt = (now - (last ?? now)) / 1000;
    last = now;
    if (dt > .5 || dt < 0) {
      this.speed = 1;
      this.seconds += Math.max(0, dt);
      return;
    }
    const target = 1 + (rate < 0 ? 9 : 7) * rate / (9600 + Math.abs(rate));
    this.speed += (target - this.speed) * (1 - Math.exp(-dt / .09));
    this.seconds += dt * this.speed;
  };
}

// Rewinding can take the animation phase below zero.
function cloudSlot(index) {
  return ((index % 3) + 3) % 3;
}

function CloudLayer() {
  const motion = new CloudMotion();
  // Composite behind precipitation, the rainbow and the dial.
  this.draw = (ctx, width, height) => {
    if (current) ctx.drawImage(current, -width / 2, -height / 2, width, height);
  };
  let current, lightKey, fade = new WeatherFade(420, true);
  let endpoints = new Map();
  // Consecutive forecast hours share almost all of their cloud pixels.
  // Keep the three animation fields in sync with prepare() below. A new
  // forecast mask only needs to sample a shape where it is newly visible.
  let geometry, travelGrid, previousDetail;
  function cloudGrid(width, height, rotation, moving, travel) {
    const key = [width, height, rotation, moving].join("/");
    const cachedGrid = travel ? travelGrid : geometry;
    if (cachedGrid?.key === key) return cachedGrid;
    const unit = SKY_SIZE / Math.min(width, height);
    const minute = new Uint16Array(width * height);
    const radius = new Float64Array(width * height);
    for (let row = 0; row < height; row++) {
      const y = (row - height / 2) * unit;
      for (let col = 0; col < width; col++) {
        const x = (col - width / 2) * unit;
        const angle = Math.atan2(y, x) - rotation - Math.PI / 2;
        const i = row * width + col;
        minute[i] = Math.floor(((angle * 720) / Math.PI + 2880) % 1440);
        radius[i] = Math.hypot(x, y);
      }
    }
    const fields = Array.from({length: moving ? 3 : 1}, () => new Map());
    function texture(shape, seconds) {
      const field = fields[moving ? cloudSlot(Math.round(seconds * 5)) : 0];
      let cached = field.get(shape);
      if (!cached) {
        cached = { pixels: new Uint8ClampedArray(width * height * 4), ready: new Uint8Array(width * height) };
        field.set(shape, cached);
      }
      if (cached.seconds !== seconds) {
        cached.ready.fill(0);
        cached.seconds = seconds;
      }
      return cached;
    }
    const grid = {key, minute, radius, texture};
    if (travel) travelGrid = grid;
    else geometry = grid;
    return grid;
  }
  let shadeKey, shade;
  function updateShade(rain, rotation) {
    const key = rain?.length ? JSON.stringify([current.width, current.height, rotation, rain]) : null;
    if (key === shadeKey) return;
    shadeKey = key;
    lightKey = shade = null;
    if (!key) return;
    const levels = rainShade(rain);
    shade = current.getContext("2d").createConicGradient(rotation + Math.PI / 2, current.width / 2, current.height / 2);
    for (let m = 0; m <= 1440; m += 5)
      shade.addColorStop(m / 1440, `rgba(34,43,54,${levels[m % 1440]})`);
  }

  // Reuse the unlit texture during playback. Source-atop keeps the gaps clear.
  function illuminate(angle, {intensity, rose, uvGlow = 0, moon = 0}, style) {
    const strength = {gold: .32, silver: .38, broken: .85, veil: .72, cells: .94, mist: .65,
      sunset: .95, front: 0}[style] ?? .72;
    const alpha = intensity * (strength + (1 - strength) * rose);
    const size = Math.min(current.width, current.height) / SKY_SIZE;
    const x = current.width / 2 + SKY_TRACK_RADIUS * size * Math.cos(angle);
    const y = current.height / 2 + SKY_TRACK_RADIUS * size * Math.sin(angle);
    const next = alpha || moon ? [Math.round(moon * 255), Math.round(x), Math.round(y), Math.round(alpha * 255), Math.round(rose * 255), Math.round(uvGlow * 255)].join("/") : "off";
    if (next === lightKey && fade.progress === 1) return;
    lightKey = fade.progress === 1 ? next : null;
    const ctx = current.getContext("2d");
    ctx.clearRect(0, 0, current.width, current.height);
    fade.draw(ctx, 0, 0, current.width, current.height);
    if (alpha) addSunlight(ctx, x, y, angle, size, alpha, rose, uvGlow);
    if (moon) {
      // Tint only the existing cloud texture. Keep the far side in blue shadow.
      const light = ctx.createRadialGradient(x, y, 0, x, y, 360 * size);
      light.addColorStop(0, "#ffffff");
      light.addColorStop(.25, "#e5f3ff");
      light.addColorStop(.55, "#91b9ed");
      light.addColorStop(1, "#394e81");
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      ctx.globalAlpha = .94 * moon;
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, current.width, current.height);
      ctx.restore();
    }
    if (shade) {
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, current.width, current.height);
      ctx.restore();
    }
  }
  function addSunlight(ctx, x, y, angle, size, alpha, rose, uvGlow) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, (345 + rose * 300) * size);
    // Cream highlights stay near the Sun. Only low sunlight colours the outer clouds pink.
    const mix = (day, twilight) => day + (twilight - day) * rose;
    glow.addColorStop(0, "#fff7e1");
    glow.addColorStop(.24, `rgba(255,${mix(240,160)},${mix(208,116)},.93)`);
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
      ctx.globalAlpha = Math.min(1, uvGlow * .36);
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, current.width, current.height);
    }
    ctx.restore();
  }
  this.hide = () => {
    current = lightKey = geometry = travelGrid = previousDetail = null;
    endpoints.clear();
    fade = new WeatherFade(420, true);
    this.active = false;
  };

  this.update = (width, height, layers, rotation, style, debug, angle, sunlight, reduced, start, fraction, moving, fast = false, rate = 0) => {
    motion.advance(performance.now(), moving ? rate : 0);
    const seconds = moving ? motion.seconds : null;
    // At high speeds successive frames can span multiple forecast hours.
    // Reduce only the diffuse field further while crossing those boundaries.
    const accelerated = Math.abs(motion.speed) > (previousDetail < 320 ? 1.5 : 2.5);
    const rapid = Math.abs(rate) > (previousDetail === 128 ? 72000 : 108000);
    const detail = (fast || accelerated) && moving && start ? (rapid ? 128 : 160) : 320;
    const keyFor = (data, resolution = detail) => data.clouds.length || data.snow.length ?
      JSON.stringify([width, height, Math.round(rotation * 100), data.clouds, data.snow, style, debug, moving, resolution]) : null;
    const key = keyFor(layers);
    if (start) {
      // Scrubbing must produce the same image at the same time, in either
      // direction. Reuse the shared boundary texture when crossing an hour.
      const next = new Map();
      const endpoint = (id, data) => {
        if (!id) return null;
        let image = next.get(id) || endpoints.get(id);
        if (!image) {
          const seed = moving && previousDetail && previousDetail !== detail
            ? endpoints.get(keyFor(data, previousDetail)) : null;
          image = makeLayer(width, height, data, rotation, style, debug, moving, detail, seed);
        }
        next.set(id, image);
        return image;
      };
      const before = endpoint(keyFor(start), start);
      const after = endpoint(key, layers);
      endpoints = next;
      previousDetail = detail;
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
      fade.update(key, () => key ? makeLayer(width, height, layers, rotation, style, debug, moving) : null,
        SKY_TINT.clear, performance.now(), reduced || !!debug);
      this.active = fade.progress < 1;
    }
    const source = fade.image || fade.previous;
    if (!source) {
      if (current) this.hide();
      return;
    }
    if (moving) {
      fade.previous?.morph?.(seconds);
      if (fade.image !== fade.previous) fade.image?.morph?.(seconds);
      lightKey = null;
    }
    if (!current) {
      current = document.createElement("canvas");
    }
    if (current.width !== source.width || current.height !== source.height) {
      current.width = source.width;
      current.height = source.height;
      lightKey = null;
    }
    updateShade(sunlight.rain, rotation);
    illuminate(angle, sunlight, style);
  };

  // Keep the forecast mask still while the density field moves underneath.
  function makeLayer(width, height, layers, rotation, style, debug, moving, detail = 320, seed = null) {
    const {cover, storm, shapes} = cloudCoverage(layers);
    const live = layers.clouds.some(layer => layer[4]) || (!debug && layers.snow.length);
    const scale = (moving ? detail : style ? 900 : live ? 480 : 300) / Math.max(width, height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(canvas.width, canvas.height);
    const grid = live ? cloudGrid(canvas.width, canvas.height, rotation, moving, detail < 320) : null;
    const mix = live ? Array.from(shapes, ([shape, weight]) => ({shape, weight})) : null;
    const heavy = layers.rain?.some(row => row[2] >= 7.5);
    const unit = SKY_SIZE / Math.min(canvas.width, canvas.height);
    function paintRows(first, end, seconds) {
      if (mix) for (const entry of mix) entry.field = grid.texture(entry.shape, seconds);
      image.data.fill(0, first * canvas.width * 4, end * canvas.width * 4);
      for (let row = first; row < end; row++) {
        const y = (row - canvas.height / 2) * unit;
        for (let col = 0; col < canvas.width; col++) {
          const x = (col - canvas.width / 2) * unit;
          const pixel = row * canvas.width + col;
          const minute = grid ? grid.minute[pixel] :
            Math.floor(((Math.atan2(y, x) - rotation - Math.PI / 2) * 720 / Math.PI + 2880) % 1440);
          const density = cover[minute];
          if (density < 0.001) continue;
          const dark = storm[minute] / density;
          const i = pixel * 4;
          if (mix) {
            // Blend premultiplied colours to avoid seams where shapes meet.
            let red = 0, green = 0, blue = 0, alpha = 0;
            for (let n = 0; n < mix.length; n++) {
              const {shape, weight, field} = mix[n];
              if (!weight[minute]) continue;
              const color = field.pixels;
              if (!field.ready[pixel]) {
                cloudPixel(color, i, shape, x, y, grid.radius[pixel], 1, true, seconds);
                field.ready[pixel] = 1;
              }
              const contribution = weight[minute] * color[i+3];
              if (contribution <= 0) continue;
              red += color[i] * contribution;
              green += color[i+1] * contribution;
              blue += color[i+2] * contribution;
              alpha += contribution;
            }
            if (alpha > 0) {
              image.data[i] = red / alpha;
              image.data[i+1] = green / alpha;
              image.data[i+2] = blue / alpha;
              image.data[i+3] = alpha;
            }
            continue;
          }
          const d = Math.hypot(x, y);
          if (style) {
            cloudPixel(image.data, (row * canvas.width + col) * 4, style, x, y, d, density, false, seconds);
            continue;
          }
          if (dark || layers.snow.length || layers.rain.length) {
            const shape = dark || heavy ? "front" : "mist";
            cloudPixel(image.data, i, shape, x, y, d, density, true, seconds);
            continue;
          }
          const drift = seconds || 0;
          const warp = y + 7 * drift + 27 * Math.sin(x / 80 + y / 102 + .32 * drift)
            + 16 * Math.sin(x / 51 - y / 83 - .41 * drift);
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
    }
    if (!moving) {
      paintRows(0, canvas.height, null);
      ctx.putImageData(image, 0, 0);
      return canvas;
    }

    // Interpolate at display speed. Prepare the following field in small
    // strips over 200 ms instead of blocking a single frame on a phone.
    const fields = Array.from({length: 3}, () => {
      const field = document.createElement("canvas");
      field.width = canvas.width;
      field.height = canvas.height;
      return field;
    });
    // When switching resolution, reuse the matching forecast's current
    // frames. The normal strip renderer replaces them without a full redraw.
    if (seed) {
      for (const source of seed.fields) {
        if (source.index == null) continue;
        const field = fields[cloudSlot(source.index)];
        field.getContext("2d").drawImage(source, 0, 0, field.width, field.height);
        field.index = source.index;
      }
      seed = null;
    }
    canvas.fields = fields;
    let pending = -1, row = 0;
    function prepare(index, end) {
      const field = fields[cloudSlot(index)];
      if (field.index === index) return field;
      if (pending !== index) {
        pending = index;
        row = 0;
      }
      if (end > row) {
        paintRows(row, end, index / 5);
        row = end;
        if (row === canvas.height) {
          field.getContext("2d").putImageData(image, 0, 0);
          field.index = index;
        }
      }
      return field;
    }
    canvas.morph = seconds => {
      const frame = seconds * 5;
      const index = Math.floor(frame), f = frame - index;
      const from = prepare(index, canvas.height);
      const to = prepare(index + 1, canvas.height);
      const reverse = motion.speed < 0;
      prepare(reverse ? index - 1 : index + 2,
        Math.ceil(canvas.height * Math.min(1, (reverse ? 1 - f : f) + .12)));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 1 - f;
      ctx.drawImage(from, 0, 0);
      ctx.globalAlpha = f;
      ctx.drawImage(to, 0, 0);
    };
    return canvas;
  }
}
