"use strict";

// Treat a track through midnight as one arc. The span distinguishes a
// full circle from an empty one even when the endpoints coincide.
function lunarTrack(moon, index = 0) {
  const spans = moon?.spans ?? [];
  const joins = spans.length > 1 && spans[0][0] === 0 && spans.at(-1)[1] === 1440;
  const [start, end] = joins && !index ? [spans.at(-1)[0], 1440 + spans[0][1]]
    : (index < spans.length - Number(joins) ? spans[index] : [0, 0]);
  return {
    centre: (start + end) / 2, length: end - start,
    riseDot: Number(end > start && moon.crossings.some(e => e.type === "rise" && e.minute === start)),
    setDot: Number(end > start && moon.crossings.some(e => e.type === "set" && e.minute === (end > 1440 ? spans[0][1] : end)))
  };
}

function solarTrack(band, peak) {
  const length = band.missing ? (band.full ? 1440 : 0) : ((band.set - band.rise + 1) % 1) * 1440;
  return {
    centre: band.missing ? 720 : band.rise * 1440 + length / 2, length, peak,
    riseDot: Number(!band.missing), setDot: Number(!band.missing)
  };
}

// Animate only the drawing. Forecasts and events still use exact local times.
class ArcMotion {
  update(target, now, instant, travelling) {
    const elapsed = Math.max(0, now - (this.last ?? now));
    this.last = now;
    if (!this.value || instant) {
      this.active = false;
      return this.value = target;
    }
    const current = this.value;
    // A full or empty track has no visible centre. Grow or shrink in place.
    if (target.length === 0 || target.length === 1440) target.centre = current.centre;
    else if (current.length === 0 || current.length === 1440) current.centre = target.centre;

    // Follow changing targets from the last displayed frame, even when a
    // fast jump skips several dates. Limit the step after an idle pause.
    const blend = 1 - Math.exp(-Math.min(40, elapsed) / (travelling ? 55 : 92));
    this.active = false;
    for (const key of Object.keys(target)) {
      let delta = target[key] - current[key];
      if (key === "centre" || key === "peak") delta -= 1440 * Math.round(delta / 1440);
      if (Math.abs(delta) < (key.endsWith("Dot") ? .005 : .08)) current[key] = target[key];
      else {
        current[key] += delta * blend;
        this.active = true;
      }
    }
    return current;
  }
}
