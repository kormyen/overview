"use strict";

const GLOBE_DEG = Math.PI / 180;
const GLOBE_DAY_MS = 86400000;
const GLOBE_J1970 = 2440588;
const GLOBE_J2000 = 2451545;
const GLOBE_OBLIQUITY = 23.4397 * GLOBE_DEG;

const TWILIGHT_DAY = -.833;
const TWILIGHT_CIVIL = -6;
const TWILIGHT_NAUTICAL = -12;
const TWILIGHT_NIGHT = -18;

function wrapLongitude(lon) {
  return ((lon % 360) + 540) % 360 - 180;
}

function clampLatitude(lat) {
  return Math.max(-90, Math.min(90, lat));
}

function globeJulian(date) {
  return date.valueOf() / GLOBE_DAY_MS - .5 + GLOBE_J1970;
}

function globeDays(date) {
  return globeJulian(date) - GLOBE_J2000;
}

function solarMeanAnomaly(d) {
  return GLOBE_DEG * (357.5291 + .98560028 * d);
}

function eclipticLongitude(meanAnomaly) {
  const centre = GLOBE_DEG * (1.9148 * Math.sin(meanAnomaly) + .02 * Math.sin(2 * meanAnomaly) +
    .0003 * Math.sin(3 * meanAnomaly));
  return meanAnomaly + centre + GLOBE_DEG * 102.9372 + Math.PI;
}

// Subsolar latitude is the solar declination. Longitude follows the Greenwich hour angle.
function subsolarPoint(date) {
  const d = globeDays(date);
  const meanAnomaly = solarMeanAnomaly(d);
  const lambda = eclipticLongitude(meanAnomaly);
  const dec = Math.asin(Math.sin(lambda) * Math.sin(GLOBE_OBLIQUITY));
  const ra = Math.atan2(
    Math.sin(lambda) * Math.cos(GLOBE_OBLIQUITY),
    Math.cos(lambda)
  );
  const sidereal = GLOBE_DEG * (280.16 + 360.9856235 * d);
  return {
    lat: dec / GLOBE_DEG,
    lon: wrapLongitude((sidereal - ra) / GLOBE_DEG * -1),
    dec,
    ra
  };
}

function solarElevation(date, lat, lon) {
  const sun = subsolarPoint(date);
  return solarElevationAt(lat, lon, sun.lat, sun.lon);
}

function solarElevationAt(lat, lon, sunLat, sunLon) {
  const phi = lat * GLOBE_DEG, lam = (lon - sunLon) * GLOBE_DEG, dec = sunLat * GLOBE_DEG;
  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(lam);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) / GLOBE_DEG;
}

function twilightBand(elevation) {
  if (elevation > TWILIGHT_DAY) return "day";
  if (elevation > TWILIGHT_CIVIL) return "civil";
  if (elevation > TWILIGHT_NAUTICAL) return "nautical";
  if (elevation > TWILIGHT_NIGHT) return "astronomical";
  return "night";
}

// North-up orthographic projection. Canvas y grows downward.
function projectOrtho(lat, lon, lat0, lon0, radius) {
  const phi = lat * GLOBE_DEG, lam = (lon - lon0) * GLOBE_DEG, phi0 = lat0 * GLOBE_DEG;
  const cosPhi = Math.cos(phi), sinPhi = Math.sin(phi);
  const cosPhi0 = Math.cos(phi0), sinPhi0 = Math.sin(phi0);
  const cosLam = Math.cos(lam), sinLam = Math.sin(lam);
  const z = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosLam;
  return {
    x: radius * cosPhi * sinLam,
    y: -radius * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosLam),
    z
  };
}

function unprojectOrtho(x, y, lat0, lon0, radius) {
  const nx = x / radius, ny = -y / radius;
  const rho = Math.hypot(nx, ny);
  if (rho > 1) return null;
  if (rho < 1e-12) return {lat: lat0, lon: wrapLongitude(lon0)};
  const c = Math.asin(Math.min(1, rho));
  const phi0 = lat0 * GLOBE_DEG;
  const lat = Math.asin(Math.cos(c) * Math.sin(phi0) + ny * Math.sin(c) * Math.cos(phi0) / rho);
  const lon = lon0 + Math.atan2(nx * Math.sin(c),
    rho * Math.cos(c) * Math.cos(phi0) - ny * Math.sin(c) * Math.sin(phi0)) / GLOBE_DEG;
  return {lat: lat / GLOBE_DEG, lon: wrapLongitude(lon)};
}

function solarOffsetMinutes(date, zone) {
  return (wallTime(date, zone) - date) / 60000;
}

const GLOBE_ZOOM_MIN = 1;
const GLOBE_ZOOM_MAX = 10;

function clampGlobeZoom(zoom) {
  return Math.max(GLOBE_ZOOM_MIN, Math.min(GLOBE_ZOOM_MAX, zoom));
}

function pinchZoom(startZoom, startDistance, distance) {
  if (!(startDistance > 1e-6) || !(distance >= 0)) return clampGlobeZoom(startZoom);
  return clampGlobeZoom(startZoom * (distance / startDistance));
}

// About 150° of longitude when the finger crosses the globe diameter at 1×.
function globeDegreesPerPixel(radius, zoom = 1) {
  return 150 / Math.max(1, radius * 2 * clampGlobeZoom(zoom));
}

function dropPointer(pointers, id) {
  pointers.delete(id);
  return pointers.size;
}

// Screen-axis pan from the drag start. Horizontal motion changes longitude only.
function panGlobeLinear(startLat, startLon, dx, dy, degPerPx) {
  const deltaLon = -dx * degPerPx;
  return {
    lat: Math.max(-85, Math.min(85, startLat + dy * degPerPx)),
    lon: wrapLongitude(startLon + deltaLon),
    deltaLon
  };
}

function dragSolarOffset(startOffset, deltaLon) {
  return startOffset + deltaLon * 4;
}

// Shortest signed correction from a continuous offset to the civil offset.
function shortestOffsetDelta(from, to) {
  let delta = to - from;
  while (delta > 720) delta -= 1440;
  while (delta < -720) delta += 1440;
  return delta;
}

function settleOffset(from, to, elapsed, duration = 520) {
  const t = Math.max(0, Math.min(1, elapsed / duration));
  const eased = 1 - (1 - t) ** 3;
  return from + shortestOffsetDelta(from, to) * eased;
}

const GLOBE_STYLE_DEFAULTS = {
  mask: 1.28,
  fade: 0.56,
  bands: true,
  filled: false,
  opacity: 1,
  sunlight: 1,
  lineWidth: 0.8,
  dot: true
};

function clampGlobeLineWidth(value) {
  return Math.max(0.5, Math.min(3, Number(value)));
}

const GLOBE_COAST_STOP = 0.012;
const GLOBE_COAST_FRICTION = 0.0045;
const GLOBE_COAST_MAX_SPEED = 0.28;

function globeReleaseVelocity(samples, releasedAt) {
  if (!samples?.length) return {lat: 0, lon: 0};
  const latest = samples[samples.length - 1];
  if (releasedAt - latest.time > 140) return {lat: 0, lon: 0};
  // Slow frames can space samples farther apart than 180 ms. Keep the pause
  // check on the latest sample, and use a wider window for the velocity.
  const windowed = samples.filter(sample => releasedAt - sample.time <= 360);
  if (windowed.length < 2) return {lat: 0, lon: 0};
  const first = windowed[0], last = windowed[windowed.length - 1];
  const dt = last.time - first.time;
  if (dt < 8) return {lat: 0, lon: 0};
  let lat = (last.lat - first.lat) / dt;
  let lon = (last.lon - first.lon) / dt;
  const speed = Math.hypot(lat, lon);
  if (speed < 0.01) return {lat: 0, lon: 0};
  if (speed > GLOBE_COAST_MAX_SPEED) {
    lat *= GLOBE_COAST_MAX_SPEED / speed;
    lon *= GLOBE_COAST_MAX_SPEED / speed;
  }
  return {lat, lon};
}

function coastGlobeStep(state, dt) {
  const decay = Math.exp(-GLOBE_COAST_FRICTION * dt);
  let latVelocity = state.latVelocity * decay;
  let lonVelocity = state.lonVelocity * decay;
  let lat = state.lat + latVelocity * dt;
  let lon = state.lon + lonVelocity * dt;
  if (lat > 85) { lat = 85; latVelocity = 0; }
  if (lat < -85) { lat = -85; latVelocity = 0; }
  const moving = Math.hypot(latVelocity, lonVelocity) >= GLOBE_COAST_STOP;
  return {lat, lon, latVelocity, lonVelocity, moving};
}

function clampGlobeMask(value) {
  return Math.max(0.9, Math.min(1.6, Number(value)));
}

function clampGlobeFadeDistance(value) {
  return Math.max(0.08, Math.min(0.9, Number(value)));
}

function clampGlobeOpacity(value) {
  return Math.max(0, Math.min(1, Number(value)));
}

function globeFadeRange(mask = GLOBE_STYLE_DEFAULTS.mask, fade = GLOBE_STYLE_DEFAULTS.fade) {
  const end = clampGlobeMask(mask);
  const width = Math.min(clampGlobeFadeDistance(fade), end - 0.2);
  return [end - width, end];
}

function readGlobeStyle(storage) {
  const read = (key, fallback) => {
    const raw = storage?.getItem(key);
    return raw == null || raw === "" ? fallback : raw;
  };
  const mask = clampGlobeMask(read("settingGlobeMask", GLOBE_STYLE_DEFAULTS.mask));
  const fade = clampGlobeFadeDistance(read("settingGlobeFade", GLOBE_STYLE_DEFAULTS.fade));
  return {
    mask: Number.isFinite(mask) ? mask : GLOBE_STYLE_DEFAULTS.mask,
    fade: Number.isFinite(fade) ? fade : GLOBE_STYLE_DEFAULTS.fade,
    bands: read("settingGlobeBands", "true") !== "false",
    filled: read("settingGlobeFilled", "false") === "true",
    opacity: (() => {
      const opacity = clampGlobeOpacity(read("settingGlobeOpacity", GLOBE_STYLE_DEFAULTS.opacity));
      return Number.isFinite(opacity) ? opacity : GLOBE_STYLE_DEFAULTS.opacity;
    })(),
    sunlight: (() => {
      const sunlight = clampGlobeOpacity(read("settingGlobeSunlight", GLOBE_STYLE_DEFAULTS.sunlight));
      return Number.isFinite(sunlight) ? sunlight : GLOBE_STYLE_DEFAULTS.sunlight;
    })(),
    lineWidth: (() => {
      const lineWidth = clampGlobeLineWidth(read("settingGlobeLineWidth", GLOBE_STYLE_DEFAULTS.lineWidth));
      return Number.isFinite(lineWidth) ? lineWidth : GLOBE_STYLE_DEFAULTS.lineWidth;
    })(),
    dot: read("settingGlobeDot", "true") !== "false"
  };
}

function writeGlobeStyle(storage, style) {
  storage.setItem("settingGlobeMask", String(style.mask));
  storage.setItem("settingGlobeFade", String(style.fade));
  storage.setItem("settingGlobeBands", String(!!style.bands));
  storage.setItem("settingGlobeFilled", String(!!style.filled));
  storage.setItem("settingGlobeOpacity", String(style.opacity));
  storage.setItem("settingGlobeSunlight", String(style.sunlight));
  storage.setItem("settingGlobeLineWidth", String(style.lineWidth));
  storage.setItem("settingGlobeDot", String(!!style.dot));
}

function resetGlobeStyle(storage) {
  writeGlobeStyle(storage, GLOBE_STYLE_DEFAULTS);
  return {...GLOBE_STYLE_DEFAULTS};
}

// Drag the globe so the surface follows the pointer. dx/dy are canvas pixels, y down.
function panGlobe(lat, lon, dx, dy, radius) {
  const phi = lat * GLOBE_DEG, lam = lon * GLOBE_DEG;
  const cphi = Math.cos(phi), sphi = Math.sin(phi);
  const clam = Math.cos(lam), slam = Math.sin(lam);
  let x = cphi * clam, y = cphi * slam, z = sphi;
  const east = [-slam, clam, 0];
  const north = [-sphi * clam, -sphi * slam, cphi];
  const ax = dx / radius, ay = dy / radius;
  x += -east[0] * ax + north[0] * ay;
  y += -east[1] * ax + north[1] * ay;
  z += -east[2] * ax + north[2] * ay;
  const n = Math.hypot(x, y, z) || 1;
  x /= n; y /= n; z /= n;
  return {
    lat: clampLatitude(Math.asin(Math.max(-1, Math.min(1, z))) / GLOBE_DEG),
    lon: wrapLongitude(Math.atan2(y, x) / GLOBE_DEG)
  };
}

function limbLight(elevation) {
  // Night limb stays dark. Twilight rises smoothly into full daylight.
  const t = Math.max(0, Math.min(1, (elevation + 12) / 18));
  return t * t * (3 - 2 * t);
}

function limbPoint(angle, lat, lon) {
  const basis = globeBasis(lat, lon);
  const east = Math.cos(angle), north = -Math.sin(angle);
  return [
    east * basis.east[0] + north * basis.north[0],
    east * basis.east[1] + north * basis.north[1],
    east * basis.east[2] + north * basis.north[2]
  ];
}

function limbLightAt(angle, date, lat, lon) {
  return limbLight(solarElevationVector(limbPoint(angle, lat, lon), sunVector(new Date(date))));
}

const MOON_ORBIT_SCALE = 1.2;

function moonEquatorial(date) {
  const d = globeDays(date);
  const longitude = GLOBE_DEG * (218.316 + 13.176396 * d);
  const anomaly = GLOBE_DEG * (134.963 + 13.064993 * d);
  const latitude = GLOBE_DEG * (93.272 + 13.229350 * d);
  const lambda = longitude + GLOBE_DEG * 6.289 * Math.sin(anomaly);
  const beta = GLOBE_DEG * 5.128 * Math.sin(latitude);
  return {
    ra: Math.atan2(
      Math.sin(lambda) * Math.cos(GLOBE_OBLIQUITY) - Math.tan(beta) * Math.sin(GLOBE_OBLIQUITY),
      Math.cos(lambda)
    ),
    dec: Math.asin(Math.sin(beta) * Math.cos(GLOBE_OBLIQUITY) + Math.cos(beta) * Math.sin(GLOBE_OBLIQUITY) * Math.sin(lambda))
  };
}

function moonVector(date) {
  const moon = moonEquatorial(date);
  const d = globeDays(date);
  const sidereal = GLOBE_DEG * (280.16 + 360.9856235 * d);
  const lon = wrapLongitude((sidereal - moon.ra) / GLOBE_DEG * -1);
  const lat = moon.dec / GLOBE_DEG;
  const phi = lat * GLOBE_DEG, lam = lon * GLOBE_DEG;
  const cphi = Math.cos(phi);
  return [cphi * Math.cos(lam), cphi * Math.sin(lam), Math.sin(phi)];
}

function moonOrbitPosition(date, lat, lon, radius) {
  const moon = moonVector(date);
  const sun = sunVector(new Date(date));
  const light = SunCalc.getMoonIllumination(date);
  const basis = globeBasis(lat, lon);
  const orbit = radius * MOON_ORBIT_SCALE;
  const east = moon[0] * basis.east[0] + moon[1] * basis.east[1] + moon[2] * basis.east[2];
  const north = moon[0] * basis.north[0] + moon[1] * basis.north[1] + moon[2] * basis.north[2];
  const z = moon[0] * basis.center[0] + moon[1] * basis.center[1] + moon[2] * basis.center[2];
  return {
    x: east * orbit,
    y: -north * orbit,
    z,
    front: z >= 0,
    scale: 1 + .12 * z,
    phase: light.phase,
    fraction: light.fraction,
    sunX: sun[0] * basis.east[0] + sun[1] * basis.east[1] + sun[2] * basis.east[2],
    sunY: -(sun[0] * basis.north[0] + sun[1] * basis.north[1] + sun[2] * basis.north[2])
  };
}

function skyMinuteAngle(minute, rotation = 0) {
  return minute * Math.PI / 720 + Math.PI / 2 + rotation;
}

function globeBasis(lat, lon) {
  const phi = lat * GLOBE_DEG, lam = lon * GLOBE_DEG;
  const cphi = Math.cos(phi), sphi = Math.sin(phi);
  const clam = Math.cos(lam), slam = Math.sin(lam);
  return {
    center: [cphi * clam, cphi * slam, sphi],
    east: [-slam, clam, 0],
    north: [-sphi * clam, -sphi * slam, cphi]
  };
}

function solarElevationVector(point, sun) {
  const dot = point[0] * sun[0] + point[1] * sun[1] + point[2] * sun[2];
  return Math.asin(Math.max(-1, Math.min(1, dot))) / GLOBE_DEG;
}

function sunVector(date) {
  const sun = subsolarPoint(date);
  const phi = sun.lat * GLOBE_DEG, lam = sun.lon * GLOBE_DEG;
  const cphi = Math.cos(phi);
  return [cphi * Math.cos(lam), cphi * Math.sin(lam), Math.sin(phi)];
}

function globeFade(rho, start, end) {
  if (rho <= start) return 1;
  if (rho >= end) return 0;
  const t = (rho - start) / (end - start);
  // Smootherstep reaches zero with a flat slope, so the rim does not band.
  return 1 - t * t * t * (t * (t * 6 - 15) + 10);
}
