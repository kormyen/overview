"use strict";

// Sunrise and sunset marks follow the hour fade, with a 50% minimum.
function skyTickOpacity(distance, riseSet, quarter, nearby) {
  if (!riseSet && (quarter || !nearby)) return 1;
  return Math.max(riseSet ? .5 : 0, Math.min(1, (2.9 - distance) * .65));
}

function skyTickColor(q, minute, band) {
  if (q === Math.floor(minute / 15)) return "#fff5db";
  if (q % 4) return "#e5e6ef";
  // Both ends of the selected hour stay bright across sunset and midnight.
  const hour = Math.floor(minute / 60);
  if (q / 4 === hour || q / 4 === (hour + 1) % 24) return "#f9fafb";
  return sunlightAt(band, q * 15).day ? "#f9fafb" : "#becce0";
}

function drawHourMarks(c, shared, a, t, band, minimal, radius = 179) {
  const hour = Math.floor(t / 60);
  const rise = band.rise * 1440, set = band.set * 1440;
  for (let q = 0; q < 96; q++) {
    let h = Math.floor(q / 4),
      part = q % 4,
      d = Math.abs(q / 4 - t / 60);
    d = Math.min(d, 24 - d);
    const special = !band.missing && (h === Math.floor(rise / 60) || h === Math.ceil(set / 60) - 1);
    if (!visibleHourMark(q, hour, d, special, minimal)) continue;
    c.save();
    c.rotate(a(q * 15));
    c.globalAlpha = skyTickOpacity(d, special, part, minimal);
    c.fillStyle = skyTickColor(q, t, band);
    shared.applyGraduationShadow(c);
    c.fillRect(radius, -0.92, part ? 4.4 : q % 24 ? 9 : 13, 1.84);
    c.restore();
  }
}

// Cache at device resolution. Align the bitmap to whole device pixels so
// replaying it does not soften the strokes. Draw directly during travel.
function DialLayer() {
  let image, key;
  this.draw = (c, x, y, radius, state, paint) => {
    const {a, e, f} = c.getTransform();
    const cx = e + x * a, cy = f + y * a;
    const half = Math.ceil(radius * a) + 12;
    if (state == null || half > 1536) return paint(c);
    const left = Math.floor(cx) - half, top = Math.floor(cy) - half;
    const next = [a, cx - left, cy - top, half, state].join("/");
    if (key !== next) {
      image ??= document.createElement("canvas");
      if (image.width !== half * 2) image.width = image.height = half * 2;
      const target = image.getContext("2d");
      target.resetTransform();
      target.clearRect(0, 0, image.width, image.height);
      target.setTransform(a, 0, 0, a, e - left, f - top);
      paint(target);
      key = next;
    }
    c.save();
    c.resetTransform();
    c.drawImage(image, left, top);
    c.restore();
  };
}
