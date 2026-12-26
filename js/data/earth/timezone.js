"use strict";

function timezoneBytes() {
  if (timezoneBytes.cache) return timezoneBytes.cache;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = TIMEZONE_GRID.replace(/=+$/, "");
  const bytes = new Uint8Array(clean.length * 3 / 4);
  let out = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = alphabet.indexOf(clean[i]) << 18 | alphabet.indexOf(clean[i + 1]) << 12 |
      (clean[i + 2] ? alphabet.indexOf(clean[i + 2]) : 0) << 6 |
      (clean[i + 3] ? alphabet.indexOf(clean[i + 3]) : 0);
    bytes[out++] = n >> 16;
    if (clean[i + 2]) bytes[out++] = n >> 8 & 255;
    if (clean[i + 3]) bytes[out++] = n & 255;
  }
  return timezoneBytes.cache = bytes;
}

// Offline IANA lookup from a 1° grid. Cell centres match the bundled table.
function timezoneAt(lat, lon) {
  const bytes = timezoneBytes();
  const x = Math.min(359, Math.max(0, Math.floor(wrapLongitude(lon) + 180)));
  const y = Math.min(179, Math.max(0, Math.floor(90 - lat)));
  const i = (y * 360 + x) * 2;
  return TIMEZONE_NAMES[bytes[i] | bytes[i + 1] << 8] || "UTC";
}

// A short drag can leave a coarse coastal cell. Keep the previous civil zone
// when the new cell is only a nautical Etc zone and the move stayed local.
function releaseTimezone(lat, lon, previousZone, previousLat, previousLon) {
  const zone = timezoneAt(lat, lon);
  // Validate each grid zone once, even when dragging across many cells.
  const supported = releaseTimezone.supported ??= new Map();
  if (!supported.has(zone)) {
    try {
      new Intl.DateTimeFormat("en", {timeZone: zone});
      supported.set(zone, true);
    } catch {
      supported.set(zone, false);
    }
  }
  if (!supported.get(zone)) return "UTC";
  if (!previousZone || zone === previousZone || !zone.startsWith("Etc/") || previousZone.startsWith("Etc/"))
    return zone;
  const moved = Math.hypot(lat - previousLat, wrapLongitude(lon - previousLon));
  return moved < 1.5 ? previousZone : zone;
}
