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
  for (const [zone, west, south, east, north, ids] of TIMEZONE_POLYGONS) {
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
  return "UTC";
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
