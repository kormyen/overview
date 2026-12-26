"use strict";

const GLOBE_RADIUS = 228;

function globeStyleOrDefault(style) {
  return style || GLOBE_STYLE_DEFAULTS;
}

const TWILIGHT_FILL = {
  day: [255, 196, 122, .16],
  civil: [255, 168, 112, .13],
  nautical: [214, 214, 226, .09],
  astronomical: [92, 118, 158, .11],
  night: [28, 38, 78, .13]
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

function coastMesh() {
  if (coastMesh.cache) return coastMesh.cache;
  coastMesh.cache = LAND_50M.map(ring => {
    const count = ring.length / 2;
    const xyz = new Float32Array(count * 3);
    const lon = new Float32Array(count);
    for (let i = 0, v = 0; i < ring.length; i += 2, v++) {
      const phi = ring[i + 1] * GLOBE_DEG, lam = ring[i] * GLOBE_DEG;
      const cphi = Math.cos(phi);
      xyz[v * 3] = cphi * Math.cos(lam);
      xyz[v * 3 + 1] = cphi * Math.sin(lam);
      xyz[v * 3 + 2] = Math.sin(phi);
      lon[v] = ring[i];
    }
    return {xyz, lon, count};
  });
  return coastMesh.cache;
}

function DrawGlobe() {
  let twilight, twilightKey, coast, coastKey;

  function coastStroke(elevation) {
    if (elevation > TWILIGHT_DAY) return "rgba(255,236,206,.88)";
    if (elevation > TWILIGHT_CIVIL) return "rgba(255,214,176,.74)";
    if (elevation > TWILIGHT_NIGHT) return "rgba(214,226,240,.58)";
    return "rgba(186,206,228,.46)";
  }

  function paintTwilight(date, lat, lon, radius, scale, fast, zoom, style) {
    const fadeRange = globeFadeRange(style.mask, style.fade);
    const extent = radius / GLOBE_RADIUS;
    const detail = fast ? .55 : Math.min(2, scale);
    // Twilight is a soft field. Cap the raster and let the display scale it.
    const size = Math.max(2, Math.min(384, Math.round(radius * 2 * detail)));
    const key = [date / 1000 | 0, lat.toFixed(fast ? 3 : 4), lon.toFixed(fast ? 3 : 4), size, fast ? 1 : 0, zoom.toFixed(3),
      fadeRange.join(","), style.bands ? 1 : 0, style.sunlight].join("/");
    if (twilightKey === key) return twilight;
    twilight ??= document.createElement("canvas");
    if (twilight.width !== size) twilight.width = twilight.height = size;
    const ctx = twilight.getContext("2d");
    const image = ctx.createImageData(size, size);
    const data = image.data;
    const sun = sunVector(new Date(date));
    const basis = globeBasis(lat, lon);
    const mid = size / 2;
    const r = mid - .5;
    for (let j = 0; j < size; j++) {
      const sy = -((j + .5 - mid) / r) * extent;
      for (let i = 0; i < size; i++) {
        const sx = ((i + .5 - mid) / r) * extent;
        const visible = sx * sx + sy * sy;
        if (visible > extent * extent) continue;
        const nx = sx / zoom, ny = sy / zoom;
        const rho2 = nx * nx + ny * ny;
        if (rho2 > 1) continue;
        const fade = globeFade(Math.sqrt(visible), fadeRange[0], fadeRange[1]);
        if (!fade) continue;
        const z = Math.sqrt(Math.max(0, 1 - rho2));
        const point = [
          z * basis.center[0] + nx * basis.east[0] + ny * basis.north[0],
          z * basis.center[1] + nx * basis.east[1] + ny * basis.north[1],
          z * basis.center[2] + nx * basis.east[2] + ny * basis.north[2]
        ];
        const elevation = solarElevationVector(point, sun);
        const fill = style.bands ? twilightFill(elevation)
          : elevation > TWILIGHT_DAY ? TWILIGHT_FILL.day : TWILIGHT_FILL.night;
        const edge = Math.min(1, (1 - Math.sqrt(rho2)) * r * .85);
        const alpha = fill[3] * fade * edge * style.sunlight;
        const p = (j * size + i) * 4;
        data[p] = fill[0];
        data[p + 1] = fill[1];
        data[p + 2] = fill[2];
        data[p + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = true;
    twilightKey = key;
    return twilight;
  }

  function drawCoastlines(c, date, lat, lon, radius, fast, visibleRadius, style) {
    const fadeRange = globeFadeRange(style.mask, style.fade);
    const sun = sunVector(new Date(date));
    const basis = globeBasis(lat, lon);
    const mesh = coastMesh();
    c.save();
    c.lineJoin = "round";
    c.lineCap = "round";
    c.lineWidth = style.lineWidth;
    const project = (ix, iy, iz) => ({
      x: radius * (ix * basis.east[0] + iy * basis.east[1] + iz * basis.east[2]),
      y: -radius * (ix * basis.north[0] + iy * basis.north[1] + iz * basis.north[2]),
      z: ix * basis.center[0] + iy * basis.center[1] + iz * basis.center[2],
      ix, iy, iz
    });
    for (const ring of mesh) {
      let drawing = false, lastStyle = "", lastAlpha = -1;
      const flush = () => {
        if (drawing) c.stroke();
        drawing = false;
      };
      const add = (prev, next, nextLon) => {
        if (!(next.z > 0 && prev.z > 0 && Math.abs(nextLon - prev.lon) <= 180)) return flush();
        const fade = globeFade(Math.hypot((next.x + prev.x) / 2, (next.y + prev.y) / 2) / visibleRadius,
          fadeRange[0], fadeRange[1]) * style.opacity;
        if (fade <= .02) return flush();
        const elevation = fast ? 0 : solarElevationVector([
          (prev.ix + next.ix) / 2, (prev.iy + next.iy) / 2, (prev.iz + next.iz) / 2
        ], sun);
        const stroke = fast ? "rgba(230,236,244,.72)" : coastStroke(elevation);
        if (!drawing || stroke !== lastStyle || Math.abs(fade - lastAlpha) > .08) {
          flush();
          c.globalAlpha = fade;
          c.strokeStyle = stroke;
          c.beginPath();
          c.moveTo(prev.x, prev.y);
          drawing = true;
          lastStyle = stroke;
          lastAlpha = fade;
        }
        c.lineTo(next.x, next.y);
      };
      let prev = null;
      for (let v = 0; v < ring.count; v++) {
        const point = project(ring.xyz[v * 3], ring.xyz[v * 3 + 1], ring.xyz[v * 3 + 2]);
        point.lon = ring.lon[v];
        if (prev) add(prev, point, point.lon);
        prev = point;
      }
      if (prev && ring.count >= 2) {
        const first = project(ring.xyz[0], ring.xyz[1], ring.xyz[2]);
        first.lon = ring.lon[0];
        add(prev, first, first.lon);
      }
      flush();
      if (style.filled) fillLand(c, ring, project, sun, visibleRadius, fadeRange, style.opacity, fast);
    }
    c.restore();
  }

  function fillLand(c, ring, project, sun, visibleRadius, fadeRange, opacity, fast) {
    const path = [];
    const push = point => path.push(point);
    let prev = null;
    const consider = (point, lon) => {
      point.lon = lon;
      if (prev && Math.abs(lon - prev.lon) > 180) {
        paintLand(c, path, sun, visibleRadius, fadeRange, opacity, fast);
        path.length = 0;
      } else if (prev && prev.z > 0 !== point.z > 0) {
        const t = prev.z / (prev.z - point.z);
        push({
          x: prev.x + (point.x - prev.x) * t,
          y: prev.y + (point.y - prev.y) * t,
          z: 0,
          ix: prev.ix + (point.ix - prev.ix) * t,
          iy: prev.iy + (point.iy - prev.iy) * t,
          iz: prev.iz + (point.iz - prev.iz) * t
        });
      }
      if (point.z > 0 || (path.length && path[path.length - 1].z === 0)) push(point.z > 0 ? point : path[path.length - 1]);
      if (point.z <= 0 && path.length) {
        paintLand(c, path, sun, visibleRadius, fadeRange, opacity, fast);
        path.length = 0;
      }
      prev = point;
    };
    for (let v = 0; v < ring.count; v++)
      consider(project(ring.xyz[v * 3], ring.xyz[v * 3 + 1], ring.xyz[v * 3 + 2]), ring.lon[v]);
    if (ring.count) consider(project(ring.xyz[0], ring.xyz[1], ring.xyz[2]), ring.lon[0]);
    paintLand(c, path, sun, visibleRadius, fadeRange, opacity, fast);
  }

  function paintLand(c, path, sun, visibleRadius, fadeRange, opacity, fast) {
    if (path.length < 3) return;
    const mid = path[Math.floor(path.length / 2)];
    const fade = globeFade(Math.hypot(mid.x, mid.y) / visibleRadius, fadeRange[0], fadeRange[1]) * opacity;
    if (fade <= .02) return;
    const elevation = fast ? 0 : solarElevationVector([mid.ix, mid.iy, mid.iz], sun);
    c.globalAlpha = fade;
    c.fillStyle = elevation > TWILIGHT_DAY ? "rgba(255,214,160,.28)" : "rgba(150,176,206,.22)";
    c.beginPath();
    c.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i++) c.lineTo(path[i].x, path[i].y);
    c.closePath();
    c.fill();
  }

  function drawContours(c, date, lat, lon, radius, visibleRadius, style) {
    const fadeRange = globeFadeRange(style.mask, style.fade);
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
    const contours = style.bands ? [
      [TWILIGHT_DAY, "rgba(255,214,160,.28)"],
      [TWILIGHT_CIVIL, "rgba(255,186,140,.22)"],
      [TWILIGHT_NAUTICAL, "rgba(210,220,236,.16)"],
      [TWILIGHT_NIGHT, "rgba(150,172,210,.16)"]
    ] : [[TWILIGHT_DAY, "rgba(255,214,160,.34)"]];
    c.save();
    c.lineWidth = Math.max(.45, visibleRadius / 360);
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
        const fade = globeFade(Math.hypot(point.x, point.y) / visibleRadius, fadeRange[0], fadeRange[1]);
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

  this.display = (c, date, lat, lon, fast = false, zoom = 1, style = GLOBE_STYLE_DEFAULTS) => {
    style = globeStyleOrDefault(style);
    const fadeRange = globeFadeRange(style.mask, style.fade);
    const visibleRadius = GLOBE_RADIUS;
    // Clip beyond the fade end so the mask reaches zero before any edge.
    const fadeRadius = visibleRadius * Math.max(fadeRange[1] + 0.16, 1.78);
    const radius = visibleRadius * clampGlobeZoom(zoom);
    const scale = Math.abs(c.getTransform().a) || 1;
    c.save();
    c.beginPath();
    c.arc(0, 0, fadeRadius, 0, Math.PI * 2);
    c.clip();
    // Screen-space mask, not the zoomed globe radius. Alpha is zero by the fade end.
    const washRadius = Math.min(radius, visibleRadius * fadeRange[1]);
    const wash = c.createRadialGradient(0, 0, 0, 0, 0, washRadius);
    wash.addColorStop(0, "rgba(255,255,255,.045)");
    wash.addColorStop(.55, "rgba(180,210,230,.02)");
    wash.addColorStop(1, "rgba(180,210,230,0)");
    c.fillStyle = wash;
    c.fillRect(-fadeRadius, -fadeRadius, fadeRadius * 2, fadeRadius * 2);
    const overlay = paintTwilight(+date, lat, lon, fadeRadius, scale, fast, radius / visibleRadius, style);
    c.save();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.drawImage(overlay, -fadeRadius, -fadeRadius, fadeRadius * 2, fadeRadius * 2);
    c.restore();
    drawContours(c, date, lat, lon, radius, visibleRadius, style);
    const coastCache = [lat.toFixed(fast ? 3 : 4), lon.toFixed(fast ? 3 : 4), +date / 60000 | 0,
      Math.round(scale * 100), fast ? 1 : 0, radius.toFixed(2), fadeRange.join(","),
      style.filled ? 1 : 0, style.opacity.toFixed(2), style.bands ? 1 : 0,
      style.lineWidth.toFixed(2), style.sunlight.toFixed(2)].join("/");
    if (coastKey !== coastCache) {
      coast ??= document.createElement("canvas");
      const detail = fast ? 1 : Math.min(2, scale);
      const size = Math.max(2, Math.round(fadeRadius * 2 * detail));
      if (coast.width !== size) coast.width = coast.height = size;
      const target = coast.getContext("2d");
      target.setTransform(size / (fadeRadius * 2), 0, 0, size / (fadeRadius * 2), size / 2, size / 2);
      target.clearRect(-fadeRadius, -fadeRadius, fadeRadius * 2, fadeRadius * 2);
      drawCoastlines(target, date, lat, lon, radius, fast, visibleRadius, style);
      coastKey = coastCache;
    }
    c.drawImage(coast, -fadeRadius, -fadeRadius, fadeRadius * 2, fadeRadius * 2);
    if (style.dot !== false) {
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
    }
    c.restore();
  };
}
