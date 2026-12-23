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

function clampPointerToGlobe(x, y, radius) {
  const dist = Math.hypot(x, y);
  if (dist <= radius * .999 || dist === 0) return {x, y};
  const scale = radius * .999 / dist;
  return {x: x * scale, y: y * scale};
}

// Keep a north-up centre that places the grabbed coordinate under the pointer.
function centerForGrab(grab, x, y, radius) {
  ({x, y} = clampPointerToGlobe(x, y, radius));
  let px = x / radius, py = -y / radius;
  const phi = grab.lat * GLOBE_DEG;
  const cosPhi = Math.cos(phi), sinPhi = Math.sin(phi);
  if (Math.abs(cosPhi) < 1e-5) {
    const lat = clampLatitude(grab.lat - py * 45);
    return {lat, lon: wrapLongitude(grab.lon)};
  }
  const maxX = Math.abs(cosPhi);
  if (Math.abs(px) > maxX) px = Math.sign(px || 1) * maxX;
  const base = Math.asin(Math.max(-1, Math.min(1, px / cosPhi)));
  let best = null;
  for (const dLon of [base, Math.PI - base]) {
    const A = sinPhi, B = cosPhi * Math.cos(dLon);
    const h = Math.hypot(A, B) || 1;
    const c = Math.max(-1, Math.min(1, py / h));
    const alpha = Math.atan2(B, A);
    for (const sign of [1, -1]) {
      const phi0 = sign * Math.acos(c) - alpha;
      if (phi0 < -Math.PI / 2 - 1e-6 || phi0 > Math.PI / 2 + 1e-6) continue;
      const lat = phi0 / GLOBE_DEG;
      const lon = wrapLongitude(grab.lon - dLon / GLOBE_DEG);
      const point = projectOrtho(grab.lat, grab.lon, lat, lon, radius);
      const err = Math.hypot(point.x - x, point.y - y);
      if (point.z >= -1e-6 && (!best || err < best.err)) best = {lat, lon, err};
    }
  }
  return best ? {lat: best.lat, lon: best.lon} : {lat: grab.lat, lon: grab.lon};
}

function solarOffsetMinutes(date, zone) {
  return (wallTime(date, zone) - date) / 60000;
}

function dragSolarOffset(startOffset, startLon, lon) {
  return startOffset + wrapLongitude(lon - startLon) * 4;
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
  return 1 - t * t * (3 - 2 * t);
}
