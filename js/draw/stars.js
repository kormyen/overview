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

function projectStar(star, frame, radius, background = false, point = {}) {
  const { x, y, z } = star;
  const [a, b, c] = frame.rotation.rot;
  const pole = x * a[2] + y * b[2] + z * c[2];
  const north = x * a[0] + y * b[0] + z * c[0];
  const up = pole * frame.sinLat - frame.sign * north * frame.cosLat;
  if ((!background && up <= 0) || pole <= -1) return null;
  const scale = radius / Math.sqrt(1 + pole);
  point.x = scale * (x * a[1] + y * b[1] + z * c[1]);
  point.y = -scale * north;
  point.up = up;
  return point;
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
function galaxyTexture(width, height, radius, frame, start, span, simplify) {
  const canvas = document.createElement("canvas");
  // Reproject the diffuse band at lower cost while the globe moves.
  const scale = (simplify ? 100 : 200) / Math.max(width, height);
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

function starOpacity(star, p, start, span, night, px, py) {
  const { x, y, up } = p;
  const landmark = skyEase((star.strength - 0.12) / 0.38);
  const field = p.mask ?? nightMask(x, y, start, span);
  const moon = 1 - (0.78 - 0.44 * landmark) * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / 1600);
  // Continue the same rotating catalogue as a faint backdrop past the
  // horizon. Only visible stars get full brightness and halos.
  const contrast = 0.56 + 0.44 * skyEase(up * 12);
  return Math.sqrt(night) * field * moon * (0.21 + contrast * Math.min(0.79, star.strength * 1.5));
}

// Clock uses local midnight. Map uses one instant across all locations.
function fixedSkyFrame(opened = new Date()) {
  let frame, location;
  return (lat, lon, zone, mapMode = false) => {
    const next = [lat, lon, mapMode ? "map" : zone].join("/");
    if (next !== location) {
      if (mapMode) {
        // Centre on the observer's zenith. Neither local midnight nor a
        // hemisphere switch should move the sky when the globe settles.
        const rotation = Astronomy.Rotation_EQJ_HOR(opened, new Astronomy.Observer(lat, lon, 0));
        frame = {rotation, sign: 1, sinLat: 1, cosLat: 0};
      } else {
        const wall = wallTime(opened, zone);
        const midnight = Math.round(+wall / DAY_MS) * DAY_MS;
        const guess = new Date(midnight + (+opened - wall));
        const date = new Date(+guess + (midnight - wallTime(guess, zone)));
        frame = polarFrame(date, lat, lon);
      }
      location = next;
    }
    return frame;
  };
}

function NightSky() {
  const getFrame = fixedSkyFrame();
  let halo;
  let stars, galaxy, key, projected, previousFrame, previousRadius, visible;
  this.draw = (c, zone, lat, lon, width, height, start, span, night, px, py, dot, glow, seconds = null, simplify = false, mapMode = false, hdr) => {
    stars ??= starDirections(HYG_STARS);
    const frame = getFrame(lat, lon, zone, mapMode);
    // Fit the furthest visible declination at the screen corners.
    const radius = Math.hypot(width, height) / (2 * Math.sqrt(1 + frame.cosLat));
    // Positions stay fixed while the Moon and twilight mask move.
    if (previousFrame !== frame || previousRadius !== radius) {
      previousFrame = frame;
      previousRadius = radius;
      // Reuse the catalogue's projected points throughout a globe drag.
      projected ??= new Array(stars.length);
      for (let i = 0; i < stars.length; i++)
        projected[i] = projectStar(stars[i], frame, radius, true, projected[i] ?? undefined);
    }
    const next = [mapMode ? "map" : zone, lat, lon, width, height, start, span].join("/");
    if (next !== key) {
      galaxy = galaxyTexture(width, height, radius, frame, start, span, mapMode);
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
    for (const i of visible) {
      const star = stars[i], p = projected[i];
      const alpha = starOpacity(star, p, start, span, night, px, py);
      if (alpha < 0.01) continue;
      const v = star.strength * (0.58 + 0.42 * skyEase(p.up * 12));
      const twinkle = seconds == null ? 1 : 1 + .18 * Math.sin(seconds * (.7 + i % 13 * .16) + i * 7.3);
      c.globalAlpha = Math.min(1, alpha * twinkle);
      dot(p.x, p.y, 0.62 + 1.17 * v, star.color);
      if (hdr && v > .12) hdr.spot(p.x, p.y, .62 + 1.17 * v, hdr.level.stars, c.globalAlpha * v);
      if (v > (simplify ? .58 : .36) && p.up > 0) {
        if (!halo) {
          halo = document.createElement("canvas");
          halo.width = halo.height = 64;
          const target = halo.getContext("2d");
          target.scale(4, 4);
          glow(8, 8, 8, "155,198,255", 1, target);
        }
        const r = 3 + 5 * v;
        c.globalAlpha *= .42 * v * skyEase(p.up * 12);
        c.drawImage(halo, p.x - r, p.y - r, 2 * r, 2 * r);
      }
    }
    c.restore();
  };
}
