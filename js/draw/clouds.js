"use strict";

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

// Rise from a clear dial centre, and finish only past the screen edge.
// Smootherstep keeps the slope at zero where the cloud layer becomes steady.
function cloudEdge(d) {
  const t = Math.max(0, Math.min(1, (d - 63) / 420));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Static cloud textures were baked with the older, shorter radial rise.
function softenCloudMask(context, width, height) {
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  const unit = SKY_SIZE / Math.min(width, height);
  for (let row = 0; row < height; row++) {
    const y = (row - height / 2) * unit;
    for (let col = 0; col < width; col++) {
      const x = (col - width / 2) * unit;
      const d = Math.hypot(x, y);
      const baked = skyEase((d - 63) / 210);
      const i = (row * width + col) * 4 + 3;
      data[i] = baked > 0.001 ? Math.min(255, data[i] * cloudEdge(d) / baked) : 0;
    }
  }
  context.putImageData(image, 0, 0);
}

function cloudPixel(data, i, style, x, y, d, cover, live = false, seconds = null, mapMode = false) {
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
  const edge = mapMode
    ? cloudEdge(d) : skyEase((d - 63) / 210);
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
  let last, held = false;
  this.seconds = 0;
  this.speed = 1;
  this.advance = (now, rate = 0, hold = false) => {
    if (last == null) this.seconds = now / 1000;
    // Do not replay time spent showing the cached sky. Limit catch-up after
    // a stall to half the interval between two cloud fields.
    const elapsed = (now - (last ?? now)) / 1000;
    const dt = held || hold ? 0 : Math.min(.1, Math.max(0, elapsed));
    last = now;
    held = hold;
    if (elapsed > .5 || elapsed < 0 || hold) this.speed = 1;
    const target = 1 + (rate < 0 ? 9 : 7) * rate / (9600 + Math.abs(rate));
    this.speed += (target - this.speed) * (1 - Math.exp(-dt / .09));
    this.seconds += dt * this.speed;
  };
}

// Rewinding can take the animation phase below zero.
function cloudSlot(index) {
  return ((index % 3) + 3) % 3;
}

function CloudLayer(art) {
  const motion = new CloudMotion();
  // Composite behind precipitation, the rainbow and the dial.
  const drift = this.drift = {x: 0, y: 0, padding: 0};
  let lastDraw, driftSeconds = 0, blend = 0;
  this.draw = (ctx, width, height, lightweight = false) => {
    if (!current) return;
    // Ease the cheap whole-layer drift in and out on the same texture.
    const now = performance.now();
    const step = Math.min(.1, (now - (lastDraw ?? now)) / 1000);
    lastDraw = now;
    blend = Math.max(0, Math.min(1, blend + (lightweight ? 1 : -1) * step));
    driftSeconds += step;
    drift.x = 4 * blend * Math.sin(driftSeconds * .32);
    drift.y = 3 * blend * Math.cos(driftSeconds * .23);
    drift.padding = 10 * blend;
    width += drift.padding;
    height += drift.padding;
    ctx.drawImage(current, drift.x - width / 2, drift.y - height / 2, width, height);
  };
  this.texture = () => current;
  let current, lightKey, fade = new WeatherFade(420, true);
  let endpoints = new Map();
  let previousDetail, painter = new CloudPainter();
  const queue = new CloudQueue();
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
  const illuminate = (angle, {intensity, rose, uvGlow = 0, moon = 0, sunPosition, moonPosition}, style) => {
    const strength = {gold: .32, silver: .38, broken: .85, veil: .72, cells: .94, mist: .65,
      sunset: .95, front: 0}[style] ?? .72;
    this.sunResponse = strength + (1 - strength) * rose;
    const alpha = intensity * this.sunResponse;
    const size = Math.min(current.width, current.height) / SKY_SIZE;
    const x = current.width / 2 + size * (sunPosition?.x ?? skyTrackRadius() * Math.cos(angle));
    const y = current.height / 2 + size * (sunPosition?.y ?? skyTrackRadius() * Math.sin(angle));
    const mx = moonPosition ? current.width / 2 + size * moonPosition.x : x;
    const my = moonPosition ? current.height / 2 + size * moonPosition.y : y;
    const next = alpha || moon ? [Math.round(moon * 255), Math.round(mx), Math.round(my), Math.round(x), Math.round(y),
      Math.round(alpha * 255), Math.round(rose * 255), Math.round(uvGlow * 255)].join("/") : "off";
    if (next === lightKey && fade.progress === 1) return;
    lightKey = fade.progress === 1 ? next : null;
    const ctx = current.getContext("2d");
    ctx.clearRect(0, 0, current.width, current.height);
    fade.draw(ctx, 0, 0, current.width, current.height);
    if (alpha) addSunlight(ctx, x, y, angle, size, alpha, rose, uvGlow);
    if (moon) {
      // Tint only the existing cloud texture. Keep the far side in blue shadow.
      const light = ctx.createRadialGradient(mx, my, 0, mx, my, 360 * size);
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
  };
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
  let lastPaint, lastKey, lastStart;
  this.hide = () => {
    lastPaint = lastDraw = null;
    blend = 0;
    current = lightKey = previousDetail = null;
    painter = new CloudPainter();
    queue.stop();
    endpoints.clear();
    fade = new WeatherFade(420, true);
    this.active = false;
  };

  this.update = (width, height, layers, rotation, style, debug, angle, sunlight, reduced, start, fraction, moving, fast = false, rate = 0, level = 0, hold = false) => {
    const now = performance.now();
    if (!moving) blend = 0;
    if ((!moving || hold) && queue.running) queue.stop();
    // At high speeds successive frames can span multiple forecast hours.
    // Reduce only the diffuse field further while crossing those boundaries.
    const accelerated = Math.abs(motion.speed) > (previousDetail <= 160 ? 1.5 : 2.5);
    const rapid = Math.abs(rate) > (previousDetail === 128 ? 72000 : 108000);
    const detail = (fast || (moving && accelerated)) && start ? (rapid ? 128 : 160) :
      moving && level >= 2 ? 240 : 320;
    // Workers have no localStorage. Capture the mode once for both painters.
    const mapMode = typeof readViewMode === "function" && readViewMode() === "map";
    const keyFor = (data, resolution = detail) => data.clouds.length || data.snow.length ?
      JSON.stringify([width, height, mapMode, Math.round(rotation * 100), data.clouds, data.snow, style, debug, moving, resolution, !moving && art?.version]) : null;
    const key = keyFor(layers);
    const startKey = start && keyFor(start);
    // Only advance on a painted frame so a quality change holds the exact
    // image last shown, even when intermediate callbacks were skipped.
    if (!hold && level && moving && !fast && !rate && !accelerated && current &&
        key === lastKey && startKey === lastStart && now - lastPaint < 1000 / 24) return;
    motion.advance(now, moving ? rate : 0, hold);
    const seconds = moving ? motion.seconds : null;
    lastPaint = now;
    lastKey = key;
    lastStart = startKey;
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
          image = makeLayer(width, height, data, rotation, style, debug, moving, mapMode, detail, seed);
        }
        next.set(id, image);
        return image;
      };
      const before = endpoint(startKey, start);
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
      fade.update(key, () => key ? makeLayer(width, height, layers, rotation, style, debug, moving, mapMode, detail) : null,
        SKY_TINT.clear, performance.now(), reduced || !!debug);
      this.active = fade.progress < 1;
    }
    const source = fade.image || fade.previous;
    if (!source) {
      if (current) this.hide();
      return;
    }
    if (moving) {
      fade.previous?.morph?.(seconds, hold);
      if (fade.image !== fade.previous) fade.image?.morph?.(seconds, hold);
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
  function makeLayer(width, height, layers, rotation, style, debug, moving, mapMode, detail = 320, seed = null) {
    const live = layers.clouds.some(layer => layer[4]) || (!debug && layers.snow.length);
    const scale = (moving || detail <= 160 ? detail : style ? 900 : live ? 480 : 300) / Math.max(width, height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!moving && live && art?.clouds(canvas, layers, rotation, mapMode)) return canvas;
    const image = ctx.createImageData(canvas.width, canvas.height);
    const spec = {width: canvas.width, height: canvas.height, layers, rotation, style, moving, live, detail, mapMode};
    const paintRows = painter.create(spec);
    if (!moving) {
      paintRows(image, 0, canvas.height, null);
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
    let pending, row = 0, requested;
    function prepare(index, end) {
      const field = fields[cloudSlot(index)];
      if (field.index === index) return field;
      if (pending !== index) {
        pending = index;
        row = 0;
      }
      if (end > row) {
        paintRows(image, row, end, index / 5);
        row = end;
        if (row === canvas.height) {
          field.getContext("2d").putImageData(image, 0, 0);
          field.index = index;
        }
      }
      return field;
    }
    canvas.morph = (seconds, hold) => {
      const frame = seconds * 5;
      const index = Math.floor(frame), f = frame - index;
      const reverse = motion.speed < 0;
      const next = reverse ? index - 1 : index + 2;
      if (requested !== next || !queue.running) requested = null;
      const from = prepare(index, canvas.height);
      const to = prepare(index + 1, canvas.height);
      const field = fields[cloudSlot(next)];
      // Only predict the spare slot. Current frames always have a synchronous
      // fallback. A late answer must never replace a frame after a reversal.
      if (!hold && field.index !== next && requested !== next) {
        if (detail >= 240 && Math.abs(motion.speed) < 1.5 && queue.submit(spec, next, pixels => {
          if (requested !== next) return;
          requested = null;
          if (field.index === next) return;
          image.data.set(pixels);
          field.getContext("2d").putImageData(image, 0, 0);
          field.index = next;
          pending = null;
        })) requested = next;
        else prepare(next, Math.ceil(canvas.height * Math.min(1, (reverse ? 1 - f : f) + .12)));
      }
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


// The worker and the synchronous path use the same pixel calculations.
function CloudPainter() {
  // Consecutive forecast hours share almost all of their cloud pixels.
  // Keep the three animation fields in sync with prepare() below. A new
  // forecast mask only needs to sample a shape where it is newly visible.
  let geometry, travelGrid;
  function cloudGrid(width, height, rotation, moving, travel, mapMode) {
    const key = [width, height, rotation, moving, mapMode].join("/");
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
  this.create = ({width, height, layers, rotation, style, moving, live, detail, mapMode}) => {
    const {cover, storm, shapes} = cloudCoverage(layers);
    const grid = live ? cloudGrid(width, height, rotation, moving, detail < 320, mapMode) : null;
    const mix = live ? Array.from(shapes, ([shape, weight]) => ({shape, weight})) : null;
    const heavy = layers.rain?.some(row => row[2] >= 7.5);
    const unit = SKY_SIZE / Math.min(width, height);
    return function paintRows(image, first, end, seconds) {
      if (mix) for (const entry of mix) entry.field = grid.texture(entry.shape, seconds);
      image.data.fill(0, first * width * 4, end * width * 4);
      for (let row = first; row < end; row++) {
        const y = (row - height / 2) * unit;
        for (let col = 0; col < width; col++) {
          const x = (col - width / 2) * unit;
          const pixel = row * width + col;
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
                cloudPixel(color, i, shape, x, y, grid.radius[pixel], 1, true, seconds, mapMode);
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
            cloudPixel(image.data, (row * width + col) * 4, style, x, y, d, density, false, seconds, mapMode);
            continue;
          }
          if (dark || layers.snow.length || layers.rain.length) {
            const shape = dark || heavy ? "front" : "mist";
            cloudPixel(image.data, i, shape, x, y, d, density, true, seconds, mapMode);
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
          image.data[i + 3] = 215 * density * folds * (mapMode
            ? cloudEdge(d) : skyEase((d - 95) / 172));
        }
      }
    };
  };
}

// Limit outstanding work to the two forecast endpoints.
function CloudQueue() {
  let worker, sequence = 0, disabled = typeof Worker === "undefined";
  const jobs = new Map();
  this.stop = () => {
    worker?.terminate();
    worker = null;
    this.running = false;
    jobs.clear();
  };
  const fail = () => {
    disabled = true;
    this.stop();
  };
  this.submit = (spec, index, done) => {
    if (disabled || jobs.size >= 2) return false;
    try {
      if (!worker) {
        worker = new Worker("js/draw/cloud-worker.js");
        this.running = true;
        worker.onerror = worker.onmessageerror = fail;
        worker.onmessage = ({data}) => {
          const finish = jobs.get(data.id);
          jobs.delete(data.id);
          finish?.(data.pixels);
        };
      }
      const id = ++sequence;
      jobs.set(id, done);
      worker.postMessage({id, spec, index});
      return true;
    } catch {
      fail();
      return false;
    }
  };
}
