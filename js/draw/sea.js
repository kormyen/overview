"use strict";

// Interpolate between hourly heights without drawing across a missing hour.
function waveHeightAt(hours, h, field = "height", wrap = true) {
  const i = Math.floor(h), f = h - i;
  const at = n => hours[wrap ? (n + 24) % 24 : n]?.[field];
  const a = at(i), b = at(i + 1);
  if (a == null || !f) return a ?? null;
  if (b == null) return null;
  const slope = (l, r) => l * r > 0 ? 2 * l * r / (l + r) : 0;
  const left = slope(a - (at(i - 1) ?? a), b - a);
  const right = slope(b - a, (at(i + 2) ?? b) - b);
  return a + (b - a) * skyEase(f) + f * (1 - f) * ((1 - f) * left - f * right);
}

function marineAt(rows, time, field) {
  return waveHeightAt(rows, (time - rows[0].time) / HOUR_MS, field, false);
}

// Spread the join across 30 degrees behind the marker. Keep the reading at the marker exact.
function rollingHeight(at, time, fraction) {
  const ahead = fraction * DAY_MS;
  const age = (DAY_MS - ahead) / HOUR_MS;
  if (age >= WAVE_BLEND_HOURS) return at(time + ahead);
  const recent = at(time + ahead - DAY_MS);
  if (age <= 0) return recent;
  const next = at(time + ahead);
  if (recent == null || next == null) return recent ?? next;
  return recent + (next - recent) * skyEase(age / WAVE_BLEND_HOURS);
}

function tideGradient(c, a, clock, series, example, waves, showLevel, showMarks, rows) {
  const pi = Math.PI;
  const origin = example ? 0 : clock.currentDayPercentage;
  const marine = showLevel && !series && !example && waves?.some(row => row?.seaLevel != null);
  const tide = !!(series || example || marine);
  const seaAt = series ? time => series.height(time) : time => marineAt(rows, time, "seaLevel");
  const steps = 240;
  const heights = Array.from({length: steps + 1}, (_, j) => {
    const f = j / steps;
    if (example) {
      const u = a((origin + f) * 1440);
      return 1.4 * Math.cos(2 * (u - 0.58)) + .3 * Math.cos(u - 1.1);
    }
    if (!tide || (marine && !rows?.length)) {
      return waveHeightAt(waves, (origin + f) * 24, tide ? "seaLevel" : "height");
    }
    return rollingHeight(seaAt, +clock.currentDate, f);
  });
  const valid = heights.filter(Number.isFinite);
  const min = Math.min(...valid), max = Math.max(...valid);
  const start = a(origin * 1440);
  // Both feeds use metres but their reference levels differ. Count from
  // the lowest level on this dial, independent of the wave height scale.
  const rise = max - min;
  const hasTide = tide && rise > .01;
  const radialSpan = 40;
  const spacing = radialSpan / Math.max(1, rise);
  const rings = Array.from({length: showMarks && hasTide ? Math.min(20, Math.ceil(rise)) : 0},
    () => c.createConicGradient(start, 0, 0));
  const edge = c.createConicGradient(start, 0, 0);
  const fading = waves?.some(row => row?.opacity != null);
  const fadeCoverage = !series && !example && waves && (fading ||
    waves.some(row => !Number.isFinite(marine ? row?.seaLevel : row?.height)));
  function coverage(hour) {
    const row = waves[(hour + 24) % 24];
    return Number.isFinite(marine ? row?.seaLevel : row?.height) ? row.opacity ?? 1 : 0;
  }
  function coverageAt(hour) {
    return Math.min(coverage(hour - 1), coverage(hour), coverage(hour + 1));
  }
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const h = heights[i];
    const hasRange = Number.isFinite(h) && max - min > .01;
    const level = hasRange ? (h - min) / (max - min) : .5;
    const alpha = skyEase((level - .2) / .8);
    // Reach zero at the last drawable sample on either side of a gap.
    const time = (origin + f) * 24;
    const hour = Math.floor(time);
    let weight = h == null ? 0 : 1;
    if (fadeCoverage) {
      const blend = skyEase(time - hour);
      const left = coverageAt(hour);
      const right = coverageAt(hour + 1);
      weight *= left + (right - left) * blend;
    }
    for (let j = 0; j < rings.length; j++) {
      const fill = hasRange ? skyEase(h - min - j) : 0;
      // The faint scale stays readable even when the blue contour disappears.
      const base = .13 * skyEase((rise - j) * 5);
      const strength = (base + weight * alpha * fill * (.53 - base)) / (1 + .26 * j);
      rings[j].addColorStop(f, `rgba(255,255,255,${strength})`);
    }
    edge.addColorStop(f, "rgba(149,246,233," + weight * (hasRange ? alpha : .78) + ")");
  }

  // The optional metre scale is independent of the circular water line.
  if (rings.length) {
    c.save();
    c.strokeStyle = "rgba(255,255,255,.23)";
    c.lineWidth = 1.25;
    c.setLineDash([3, 5]);
    c.beginPath();
    c.arc(0, 0, 201, 0, 2 * pi);
    c.stroke();
    c.restore();
  }
  c.lineWidth = 1.45;
  rings.forEach((gradient, j) => {
    if ((j + 1) * spacing > radialSpan) return;
    c.strokeStyle = gradient;
    c.beginPath();
    c.arc(0, 0, 201 + (j + 1) * spacing, 0, 2 * pi);
    c.stroke();
  });
  // Short half-metre arcs at high water keep the full rings easy to count.
  // Omit them when the scale is too crowded to separate the marks.
  if (rings.length && spacing >= 10) {
    c.lineWidth = 1.35;
    for (let i = 0; i < steps; i++) {
      const h = heights[i], prev = heights[(i + steps - 1) % steps], next = heights[(i + 1) % steps];
      if (h == null || prev == null || next == null || !(h > prev && h >= next)) continue;
      // Interpolate the peak between samples so the marks stay steady during a drag.
      const offset = .5 * (next - prev) / (2 * h - prev - next);
      const peak = start + 2 * pi * (i + offset) / steps;
      const strength = skyEase(((h - min) / rise - .2) / .8) * skyEase((spacing - 10) / 2);
      for (let j = 0; j < rings.length; j++) {
        const fill = skyEase((h - min - j - .4) * 10);
        if (!fill) break;
        c.strokeStyle = `rgba(255,255,255,${.34 * strength * fill / (1 + .26 * j)})`;
        c.beginPath();
        c.arc(0, 0, 201 + (j + .5) * spacing, peak - .085, peak + .085);
        c.stroke();
      }
    }
  }
  return edge;
}

// Keep the forecast contour until the next reading. Only its glow pulses.
function drawSkyTide(c, a, clock, series, example, waves, glow = 0, showLevel = true, showMarks = false, rows = null, cache = null) {
  const pi = Math.PI;
  c.save();
  let edge = cache?.edge;
  if (!edge || showMarks) {
    edge = tideGradient(c, a, clock, series, example, waves, showLevel, showMarks, rows);
    if (cache && !showMarks) cache.edge = edge;
  }
  // Match the Watch. Height changes opacity only, including during animation.
  function trace() {
    c.beginPath();
    c.arc(0, 0, 228, 0, 2 * pi);
  }
  c.strokeStyle = edge;
  if (glow > 0) {
    // As on the sunlight arc, only the blurred light of the wide strokes
    // reaches the canvas. The glow follows the same fade as the fine core.
    c.save();
    // Clip the cyan bloom inward, toward the Earth centre. Stroke the rim separately.
    trace();
    c.clip();
    const scale = c.getTransform().a;
    const offset = c.canvas.width / scale + 300;
    c.translate(-offset, 0);
    c.shadowOffsetX = offset * scale;
    c.globalCompositeOperation = "screen";
    trace();
    for (const [width, blur, opacity, color] of [
      [16, 25, .24, "#35bdcb"],
      [6, 10, .38, "#46dcd5"],
      [2.5, 4, .48, "#80f6eb"]
    ]) {
      c.lineWidth = width;
      c.shadowBlur = blur * scale;
      c.shadowColor = color;
      c.globalAlpha = Math.min(1, glow * opacity);
      c.stroke();
    }
    c.restore();
  }
  if (series && series.estimated(+clock.currentDate)) c.setLineDash([3, 6]);
  trace();
  c.lineWidth = 1.7;
  c.stroke();
  c.restore();
}

// Map mode keeps the cyan rim, without tide height or gaps.
function drawUniformWater(c, radius, glow = 0) {
  const pi = Math.PI;
  const scale = c.getTransform().a;
  // Skip the shadow passes once even the inner glow is beyond the corners.
  if (radius > Math.hypot(c.canvas.width, c.canvas.height) / (2 * scale) + 80) return;
  c.save();
  function trace() {
    c.beginPath();
    c.arc(0, 0, radius, 0, 2 * pi);
  }
  c.strokeStyle = "rgba(149,246,233,.78)";
  if (glow > 0) {
    c.save();
    trace();
    c.clip();
    const offset = c.canvas.width / scale + radius + 72;
    c.translate(-offset, 0);
    c.shadowOffsetX = offset * scale;
    c.globalCompositeOperation = "screen";
    trace();
    for (const [width, blur, opacity, color] of [
      [16, 25, .24, "#35bdcb"],
      [6, 10, .38, "#46dcd5"],
      [2.5, 4, .48, "#80f6eb"]
    ]) {
      c.lineWidth = width;
      c.shadowBlur = blur * scale;
      c.shadowColor = color;
      c.globalAlpha = Math.min(1, glow * opacity);
      c.stroke();
    }
    c.restore();
  }
  trace();
  c.lineWidth = 1.7;
  c.stroke();
  c.restore();
}
