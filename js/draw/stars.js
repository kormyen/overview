"use strict";

// J2000 unit vectors for a polar equal-area map.
// Astronomy Engine includes precession, nutation and local sidereal rotation.
function starDirections(catalog) {
  const stars = [];
  for (let i = 0; i < catalog.length; i += 4) {
    const ra = (catalog[i] * Math.PI) / 180000;
    const dec = (catalog[i + 1] * Math.PI) / 180000;
    const mag = catalog[i + 2] / 100,
      bv = catalog[i + 3] / 100;
    stars.push({
      x: Math.cos(ra) * Math.cos(dec),
      y: Math.sin(ra) * Math.cos(dec),
      z: Math.sin(dec),
      // Keep faint stars small and preserve differences among the brightest stars.
      strength: 1 / (1 + 10 ** ((mag - 3.1) * 0.38)),
      color: bv < 0.2 ? "#bedcff" : bv < 0.75 ? "#f2f7ff" : bv < 1.3 ? "#ffdfaf" : "#ffb57d"
    });
  }
  return stars;
}

// Centre the visible celestial pole on the clock. The observer's zenith
// lies towards twelve o'clock in the south and six o'clock in the north.
function polarFrame(date, lat, lon) {
  const sign = lat < 0 ? -1 : 1;
  const rotation = Astronomy.Rotation_EQJ_HOR(date, new Astronomy.Observer(sign * 90, lon, 0));
  const latitude = (Math.abs(lat) * Math.PI) / 180;
  return { rotation, sign, sinLat: Math.sin(latitude), cosLat: Math.cos(latitude) };
}

function projectStar(star, frame, radius, background = false) {
  const { x, y, z } = star;
  const [a, b, c] = frame.rotation.rot;
  const pole = x * a[2] + y * b[2] + z * c[2];
  const north = x * a[0] + y * b[0] + z * c[0];
  const up = pole * frame.sinLat - frame.sign * north * frame.cosLat;
  if ((!background && up <= 0) || pole <= -1) return null;
  const scale = radius / Math.sqrt(1 + pole);
  return {
    x: scale * (x * a[1] + y * b[1] + z * c[1]),
    y: -scale * north,
    up
  };
}

// Fade towards both twilight boundaries and the point where they meet.
// The same mask is used for discrete stars and the diffuse galactic band.
function nightMask(x, y, start, span) {
  const turn = Math.PI * 2;
  const angle = (((Math.atan2(y, x) - start) % turn) + turn) % turn;
  const depth = span >= turn ? 1 : skyEase(Math.min(angle, span - angle) / 0.65);
  return depth * skyEase(Math.hypot(x, y) / 185);
}

// A soft illustration centred on the galactic plane, with a brighter core.
// Project each texel back into the sky using the inverse of the star projection.
function galaxyTexture(width, height, radius, frame, start, span) {
  const canvas = document.createElement("canvas");
  const scale = 200 / Math.max(width, height);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(canvas.width, canvas.height);
  const [core, , pole] = Astronomy.CombineRotation(Astronomy.Rotation_GAL_EQJ(), frame.rotation).rot;
  for (let j = 0; j < canvas.height; j++) {
    const n = ((0.5 - (j + 0.5) / canvas.height) * height) / radius;
    for (let i = 0; i < canvas.width; i++) {
      const w = (((i + 0.5) / canvas.width - 0.5) * width) / radius;
      const axial = 1 - n * n - w * w;
      if (axial <= -1) continue;
      const k = Math.sqrt(1 + axial);
      const up = axial * frame.sinLat - frame.sign * k * n * frame.cosLat;

      const dot = (v) => k * (n * v[0] + w * v[1]) + axial * v[2];
      const lat = dot(pole),
        center = Math.max(0, dot(core)) ** 6;
      const band = Math.exp(-lat * lat * 34) * (1 - 0.42 * Math.exp(-lat * lat * 760));
      const index = (j * canvas.width + i) * 4;
      image.data[index] = 146 + 94 * center;
      image.data[index + 1] = 178;
      image.data[index + 2] = 255 - 90 * center;
      image.data[index + 3] =
        (33 + 23 * center) *
        band *
        (0.48 + 0.52 * skyEase(up * 8)) *
        nightMask(w * radius, -n * radius, start, span);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Zero-based rows in the bundled HYG subset. These paths only connect
// projected catalogue stars. They do not add or relocate stars.
const SKY_PATTERNS = {
  "Southern Cross": [
    [4650, 4681],
    [4573, 4770]
  ],
  Pointers: [[5174, 5365]],
  "Big Dipper": [
    [4221, 4211, 4467, 4576, 4221],
    [4576, 4809, 4958, 5090]
  ],
  Cassiopeia: [[57, 203, 291, 433, 578]],
  Orion: [
    [2064, 1810, 1866, 1911, 1954, 2064],
    [1866, 1723, 2007, 1954]
  ],
  Scorpius: [
    [5880, 5849, 5840],
    [5849, 5987, 6031, 6062, 6143, 6154, 6282, 6462, 6494, 6518, 6438, 6414]
  ],
  "Northern Cross": [
    [7737, 7606, 7241],
    [7340, 7606, 7761]
  ],
  "Great Square": [[49, 73, 8583, 8577, 49]],
  Teapot: [
    [6637, 6738, 6792, 6914, 6989, 7088, 7057, 6914],
    [6738, 6766, 7057]
  ],
  "Summer Triangle": [[6855, 7737, 7378, 6855]]
};

function starOpacity(star, p, start, span, night, px, py) {
  const { x, y, up } = p;
  const landmark = skyEase((star.strength - 0.12) / 0.38);
  const field = p.mask ?? nightMask(x, y, start, span);
  const moon = 1 - (0.78 - 0.44 * landmark) * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / 1600);
  // Continue the same rotating catalogue as a faint backdrop past the
  // horizon. Only visible stars get full brightness, halos and guides.
  const contrast = 0.56 + 0.44 * skyEase(up * 12);
  return Math.sqrt(night) * field * moon * (0.21 + contrast * Math.min(0.79, star.strength * 1.5));
}

function drawGuides(c, points) {
  c.lineWidth = 0.85;
  c.strokeStyle = "#bcdcff";
  for (const paths of Object.values(SKY_PATTERNS)) {
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        const a = points.get(path[i - 1]),
          b = points.get(path[i]);
        if (!a || !b) continue;
        c.globalAlpha = 0.34 * Math.min(a.alpha, b.alpha);
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
    }
  }
}

// Use one midnight sky for this session. The displayed clock can travel
// through time without changing the star positions or the galactic plane.
function fixedSkyFrame(opened = new Date()) {
  let frame, location;
  return (lat, lon, zone) => {
    const next = [lat, lon, zone].join("/");
    if (next !== location) {
      const wall = wallTime(opened, zone);
      const midnight = Math.round(+wall / DAY_MS) * DAY_MS;
      const guess = new Date(midnight + (+opened - wall));
      const date = new Date(+guess + (midnight - wallTime(guess, zone)));
      frame = polarFrame(date, lat, lon);
      location = next;
    }
    return frame;
  };
}

function NightSky() {
  const getFrame = fixedSkyFrame();
  let stars, galaxy, key, projected, previousFrame, previousRadius, visible;
  this.draw = (c, zone, lat, lon, width, height, start, span, night, px, py, dot, glow, seconds = null) => {
    stars ??= starDirections(HYG_STARS);
    const frame = getFrame(lat, lon, zone);
    // Fit the furthest visible declination at the screen corners.
    const radius = Math.hypot(width, height) / (2 * Math.sqrt(1 + frame.cosLat));
    // Positions stay fixed while the Moon and twilight mask move.
    if (previousFrame !== frame || previousRadius !== radius) {
      previousFrame = frame;
      previousRadius = radius;
      projected = stars.map(star => projectStar(star, frame, radius, true));
    }
    const next = [zone, lat, lon, width, height, start, span].join("/");
    if (next !== key) {
      galaxy = galaxyTexture(width, height, radius, frame, start, span);
      visible = [];
      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        if (!p || Math.abs(p.x) > width / 2 + 8 || Math.abs(p.y) > height / 2 + 8) continue;
        p.mask = nightMask(p.x, p.y, start, span);
        if (p.mask > 0) visible.push(i);
      }
      key = next;
    }
    c.save();
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = night;
    c.drawImage(galaxy, -width / 2, -height / 2, width, height);
    const guides = settings.constellations.value ? new Map() : null;
    for (const i of visible) {
      const star = stars[i], p = projected[i];
      const alpha = starOpacity(star, p, start, span, night, px, py);
      if (alpha < 0.01) continue;
      if (guides && p.up > 0 && star.strength > 0.12)
        guides.set(i, { ...p, alpha: alpha * skyEase(p.up * 12) });
      const v = star.strength * (0.58 + 0.42 * skyEase(p.up * 12));
      const twinkle = seconds == null ? 1 : 1 + .18 * Math.sin(seconds * (.7 + i % 13 * .16) + i * 7.3);
      c.globalAlpha = Math.min(1, alpha * twinkle);
      dot(p.x, p.y, 0.62 + 1.17 * v, star.color);
      if (v > 0.36 && p.up > 0) glow(p.x, p.y, 3 + 5 * v, "155,198,255", 0.42 * v * skyEase(p.up * 12));
    }
    if (guides) drawGuides(c, guides);
    c.restore();
  };
}
