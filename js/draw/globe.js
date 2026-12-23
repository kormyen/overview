"use strict";

const GLOBE_RADIUS = 228;
const GLOBE_COAST_FADE = [.38, .86];
const GLOBE_TWILIGHT_FADE = [.1, .62];

const TWILIGHT_FILL = {
  day: [255, 196, 122, .055],
  civil: [255, 168, 112, .048],
  nautical: [214, 214, 226, .032],
  astronomical: [92, 118, 158, .038],
  night: [28, 38, 78, .05]
};

function twilightFill(elevation) {
  const bands = [
    [TWILIGHT_DAY, TWILIGHT_FILL.day, TWILIGHT_FILL.civil],
    [TWILIGHT_CIVIL, TWILIGHT_FILL.civil, TWILIGHT_FILL.nautical],
    [TWILIGHT_NAUTICAL, TWILIGHT_FILL.nautical, TWILIGHT_FILL.astronomical],
    [TWILIGHT_NIGHT, TWILIGHT_FILL.astronomical, TWILIGHT_FILL.night]
  ];
  if (elevation > TWILIGHT_DAY + .7) return TWILIGHT_FILL.day;
  if (elevation < TWILIGHT_NIGHT - .7) return TWILIGHT_FILL.night;
  for (const [edge, above, below] of bands) {
    const d = elevation - edge;
    if (Math.abs(d) <= .7) {
      const t = (d + .7) / 1.4;
      return above.map((v, i) => below[i] + (v - below[i]) * t);
    }
    if (d > 0) return above;
  }
  return TWILIGHT_FILL.night;
}

function DrawGlobe() {
  let twilight, twilightKey, coast, coastKey;

  function coastStroke(elevation) {
    if (elevation > TWILIGHT_DAY) return "rgba(255,236,206,.7)";
    if (elevation > TWILIGHT_CIVIL) return "rgba(255,214,176,.56)";
    if (elevation > TWILIGHT_NIGHT) return "rgba(214,226,240,.42)";
    return "rgba(186,206,228,.34)";
  }

  function paintTwilight(date, lat, lon, radius, scale) {
    const size = Math.max(2, Math.round(radius * 2 * scale));
    const key = [date / 1000 | 0, lat.toFixed(4), lon.toFixed(4), size].join("/");
    if (twilightKey === key) return twilight;
    twilight ??= document.createElement("canvas");
    if (twilight.width !== size) twilight.width = twilight.height = size;
    const ctx = twilight.getContext("2d");
    const image = ctx.createImageData(size, size);
    const data = image.data;
    const sun = subsolarPoint(new Date(date));
    const mid = size / 2;
    const r = mid - .5;
    for (let j = 0; j < size; j++) {
      const y = (j + .5 - mid) / r;
      for (let i = 0; i < size; i++) {
        const x = (i + .5 - mid) / r;
        const rho = Math.hypot(x, y);
        const fade = globeFade(rho, GLOBE_TWILIGHT_FADE[0], GLOBE_TWILIGHT_FADE[1]);
        if (!fade || rho > 1) continue;
        const geo = unprojectOrtho(x * radius, y * radius, lat, lon, radius);
        if (!geo) continue;
        const elevation = solarElevationAt(geo.lat, geo.lon, sun.lat, sun.lon);
        const fill = twilightFill(elevation);
        const edge = Math.min(1, (1 - rho) * r * .85);
        const alpha = fill[3] * fade * edge;
        const p = (j * size + i) * 4;
        data[p] = fill[0];
        data[p + 1] = fill[1];
        data[p + 2] = fill[2];
        data[p + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
    twilightKey = key;
    return twilight;
  }

  function drawCoastlines(c, date, lat, lon, radius) {
    const sun = subsolarPoint(new Date(date));
    c.save();
    c.lineJoin = "round";
    c.lineCap = "round";
    c.lineWidth = Math.max(.55, radius / 280);
    for (const ring of LAND_50M) {
      let prev = null;
      for (let i = 0; i < ring.length; i += 2) {
        const point = projectOrtho(ring[i + 1], ring[i], lat, lon, radius);
        if (prev && point.z > 0 && prev.z > 0 && Math.abs(ring[i] - prev.lon) <= 180) {
          const mx = (point.x + prev.x) / 2, my = (point.y + prev.y) / 2;
          const fade = globeFade(Math.hypot(mx, my) / radius, GLOBE_COAST_FADE[0], GLOBE_COAST_FADE[1]);
          if (fade > .02) {
            const geo = unprojectOrtho(mx, my, lat, lon, radius);
            const elevation = geo ? solarElevationAt(geo.lat, geo.lon, sun.lat, sun.lon) : -20;
            c.globalAlpha = fade;
            c.strokeStyle = coastStroke(elevation);
            c.beginPath();
            c.moveTo(prev.x, prev.y);
            c.lineTo(point.x, point.y);
            c.stroke();
          }
        }
        prev = {x: point.x, y: point.y, z: point.z, lon: ring[i]};
      }
      if (prev && ring.length >= 4) {
        const first = projectOrtho(ring[1], ring[0], lat, lon, radius);
        if (first.z > 0 && prev.z > 0 && Math.abs(ring[0] - prev.lon) <= 180) {
          const mx = (first.x + prev.x) / 2, my = (first.y + prev.y) / 2;
          const fade = globeFade(Math.hypot(mx, my) / radius, GLOBE_COAST_FADE[0], GLOBE_COAST_FADE[1]);
          if (fade > .02) {
            const geo = unprojectOrtho(mx, my, lat, lon, radius);
            const elevation = geo ? solarElevationAt(geo.lat, geo.lon, sun.lat, sun.lon) : -20;
            c.globalAlpha = fade;
            c.strokeStyle = coastStroke(elevation);
            c.beginPath();
            c.moveTo(prev.x, prev.y);
            c.lineTo(first.x, first.y);
            c.stroke();
          }
        }
      }
    }
    c.restore();
  }

  function drawContours(c, date, lat, lon, radius) {
    const sun = subsolarPoint(date);
    const origin = [
      Math.cos(sun.lat * GLOBE_DEG) * Math.cos(sun.lon * GLOBE_DEG),
      Math.cos(sun.lat * GLOBE_DEG) * Math.sin(sun.lon * GLOBE_DEG),
      Math.sin(sun.lat * GLOBE_DEG)
    ];
    const east = [-Math.sin(sun.lon * GLOBE_DEG), Math.cos(sun.lon * GLOBE_DEG), 0];
    const north = [
      -Math.sin(sun.lat * GLOBE_DEG) * Math.cos(sun.lon * GLOBE_DEG),
      -Math.sin(sun.lat * GLOBE_DEG) * Math.sin(sun.lon * GLOBE_DEG),
      Math.cos(sun.lat * GLOBE_DEG)
    ];
    const contours = [
      [TWILIGHT_DAY, "rgba(255,214,160,.14)"],
      [TWILIGHT_CIVIL, "rgba(255,186,140,.1)"],
      [TWILIGHT_NAUTICAL, "rgba(210,220,236,.08)"],
      [TWILIGHT_NIGHT, "rgba(150,172,210,.08)"]
    ];
    c.save();
    c.lineWidth = Math.max(.45, radius / 360);
    for (const [elevation, color] of contours) {
      const delta = (90 - elevation) * GLOBE_DEG;
      const cd = Math.cos(delta), sd = Math.sin(delta);
      c.strokeStyle = color;
      c.beginPath();
      let drawing = false;
      for (let i = 0; i <= 180; i++) {
        const theta = i / 180 * Math.PI * 2;
        const ct = Math.cos(theta), st = Math.sin(theta);
        const vx = cd * origin[0] + sd * (ct * east[0] + st * north[0]);
        const vy = cd * origin[1] + sd * (ct * east[1] + st * north[1]);
        const vz = cd * origin[2] + sd * (ct * east[2] + st * north[2]);
        const plat = Math.asin(Math.max(-1, Math.min(1, vz))) / GLOBE_DEG;
        const plon = Math.atan2(vy, vx) / GLOBE_DEG;
        const point = projectOrtho(plat, plon, lat, lon, radius);
        const fade = globeFade(Math.hypot(point.x, point.y) / radius, GLOBE_TWILIGHT_FADE[0], GLOBE_TWILIGHT_FADE[1]);
        if (point.z > 0 && fade > .04) {
          if (!drawing) {
            c.moveTo(point.x, point.y);
            drawing = true;
          } else c.lineTo(point.x, point.y);
        } else drawing = false;
      }
      c.stroke();
    }
    c.restore();
  }

  this.display = (c, date, lat, lon) => {
    const radius = GLOBE_RADIUS;
    const scale = Math.abs(c.getTransform().a) || 1;
    c.save();
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.clip();
    const wash = c.createRadialGradient(0, 0, 0, 0, 0, radius);
    wash.addColorStop(0, "rgba(255,255,255,.045)");
    wash.addColorStop(.55, "rgba(180,210,230,.02)");
    wash.addColorStop(1, "rgba(180,210,230,0)");
    c.fillStyle = wash;
    c.fillRect(-radius, -radius, radius * 2, radius * 2);
    const overlay = paintTwilight(+date, lat, lon, radius, Math.min(2, scale));
    c.drawImage(overlay, -radius, -radius, radius * 2, radius * 2);
    drawContours(c, date, lat, lon, radius);
    const coastCache = [lat.toFixed(4), lon.toFixed(4), +date / 60000 | 0, Math.round(scale * 100)].join("/");
    if (coastKey !== coastCache) {
      coast ??= document.createElement("canvas");
      const size = Math.max(2, Math.round(radius * 2 * Math.min(2, scale)));
      if (coast.width !== size) coast.width = coast.height = size;
      const target = coast.getContext("2d");
      target.setTransform(size / (radius * 2), 0, 0, size / (radius * 2), size / 2, size / 2);
      target.clearRect(-radius, -radius, radius * 2, radius * 2);
      drawCoastlines(target, date, lat, lon, radius);
      coastKey = coastCache;
    }
    c.drawImage(coast, -radius, -radius, radius * 2, radius * 2);
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, 7);
    glow.addColorStop(0, "rgba(255,248,230,.9)");
    glow.addColorStop(.35, "rgba(255,214,150,.35)");
    glow.addColorStop(1, "rgba(255,214,150,0)");
    c.fillStyle = glow;
    c.beginPath();
    c.arc(0, 0, 7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(255,252,244,.95)";
    c.beginPath();
    c.arc(0, 0, 1.35, 0, Math.PI * 2);
    c.fill();
    c.restore();
  };
}
