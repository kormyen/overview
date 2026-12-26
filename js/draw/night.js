"use strict";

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

  draw(c, frames, width, height, rotation, glow, dot, hdr) {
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
      hdr?.meteor(c.getTransform(), size, length, opacity);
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
