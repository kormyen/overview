"use strict";

// Decode each shared border only when a lookup reaches its polygon.
function timezoneArc(id) {
  const arc = TIMEZONE_ARCS[id];
  if (typeof arc !== "string") return arc;
  const points = [];
  for (let i = 0; i < arc.length;) {
    let value = 0, shift = 0, digit;
    do {
      digit = arc.charCodeAt(i++) - 63;
      value |= (digit & 31) << shift;
      shift += 5;
    } while (digit >= 32);
    const delta = (value >>> 1) ^ -(value & 1);
    points.push((points[points.length - 2] ?? 0) + delta);
  }
  return TIMEZONE_ARCS[id] = Int32Array.from(points);
}

function timezoneAt(lat, lon) {
  const {scale, translate} = TIMEZONE_TRANSFORM;
  const x = (wrapLongitude(lon) - translate[0]) / scale[0];
  const y = (Math.max(-90, Math.min(89.999999, lat)) - translate[1]) / scale[1];
  const zone = timezonePolygon(TIMEZONE_POLYGONS, x, y);
  if (zone && !zone.startsWith("Etc/")) return zone;
  const band = timezonePolygon(TIMEZONE_BANDS, x, y) || zone || "UTC";
  const coasts = TIMEZONE_COASTS[band];
  return (coasts && coastalTimezone(x, y, lat, coasts)) || band;
}

function timezonePolygon(polygons, x, y) {
  for (const [zone, west, south, east, north, ids] of polygons) {
    if (x < west || x >= east || y < south || y >= north) continue;
    // Count all crossings to the east, including the edges of holes.
    let inside = false;
    for (const id of ids) {
      const points = timezoneArc(id);
      for (let i = 2; i < points.length; i += 2) {
        const ay = points[i - 1], by = points[i + 1];
        if ((ay > y) === (by > y)) continue;
        const ax = points[i - 2], bx = points[i];
        if (x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
      }
    }
    if (inside) return zone;
  }
  return null;
}

// Within 200 nautical miles of a matching civil boundary, use its seasonal
// rules. Compare point-to-segment distances in local degrees of latitude.
function coastalTimezone(x, y, lat, coasts) {
  const [sx, sy] = TIMEZONE_TRANSFORM.scale;
  const dx = sx * Math.cos(lat * Math.PI / 180);
  const radius = 200 / 60;
  let best = radius * radius, nearest;
  for (const [zone, west, south, east, north, id] of coasts) {
    if (y < south - radius / sy || y > north + radius / sy) continue;
    // Choose the closest copy of this edge across the date line.
    const px = x + Math.round(((west + east) / 2 - x) * sx / 360) * 360 / sx;
    if (px < west - radius / dx || px > east + radius / dx) continue;
    const points = timezoneArc(id);
    for (let i = 2; i < points.length; i += 2) {
      const ax = (points[i - 2] - px) * dx, ay = (points[i - 1] - y) * sy;
      const vx = (points[i] - points[i - 2]) * dx, vy = (points[i + 1] - points[i - 1]) * sy;
      const length2 = vx * vx + vy * vy;
      const t = length2 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / length2)) : 0;
      const distance2 = (ax + t * vx) ** 2 + (ay + t * vy) ** 2;
      if (distance2 < best) {
        nearest = zone;
        best = distance2;
      }
    }
  }
  return nearest;
}

function releaseTimezone(lat, lon) {
  const zone = timezoneAt(lat, lon);
  const supported = releaseTimezone.supported ??= new Map();
  if (!supported.has(zone)) {
    try {
      new Intl.DateTimeFormat("en", {timeZone: zone});
      supported.set(zone, true);
    } catch {
      supported.set(zone, false);
    }
  }
  return supported.get(zone) ? zone : "UTC";
}
