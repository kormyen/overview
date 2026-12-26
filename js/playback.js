"use strict";

function eventDuration(delta) {
  const days = Math.abs(delta) / DAY_MS;
  return 1000 * Math.max(0.5, Math.min(1, days / 7), days / 365.25);
}

// Blend the normal drag speed into a fixed limit near either ruler edge.
function swipeSpeed(distance, halfWidth) {
  const px = Math.abs(distance);
  if (px < 3) return 0;
  const f = Math.max(0, Math.min(1, (px / halfWidth - .72) / .26));
  const limit = 30 * DAY_MS / 1000;
  const base = Math.min(limit, px * px * 3.6);
  return Math.sign(distance) * (base + (limit - base) * f * f * (3 - 2 * f));
}

// Keep the first day of a swipe sharp, including when it crosses midnight.
// After that, ease in between one and three days per second.
function swipeBlur(rate, delta) {
  const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const daysPerSecond = Math.abs(rate) * 1000 / DAY_MS;
  return Math.sign(rate) * .55 * ease((daysPerSecond - 1) / 2) * ease((Math.abs(delta) / DAY_MS - 1) * 2);
}

function speedBlur(rate, mapMode = false) {
  const strength = rate / (Math.abs(rate) + 38000);
  if (!mapMode) return strength;
  // Ease Map blur in from six to twelve simulated hours per second.
  const start = DAY_MS / 4000;
  if (Math.abs(rate) <= start) return 0;
  const t = Math.min(1, (Math.abs(rate) - start) / start);
  return strength * t * t * (3 - 2 * t);
}

// Use the slope of the same easing curve as the clock. This also works
// when a single frame crosses several days or the eclipse approach point.
function jumpBlur(jump, fraction, mapMode = false) {
  const {from, target, duration, f} = jumpSegment(jump, fraction);
  const slope = 4 * f * (1 - f);
  const rate = (target - from) * 1.5 * slope / duration;
  // Build quickly on short trips. Ease out even when the peak speed is
  // many years per second, so the last frame never snaps into focus.
  return speedBlur(rate, mapMode) * Math.sqrt(slope);
}

function jumpOffset(jump, fraction) {
  const {from, target, f} = jumpSegment(jump, fraction);
  return from + (target - from) * f * f * (3 - 2 * f);
}

// Reserve the last part of long jumps for the shadow crossing the disc.
function jumpSegment({from, target, approach, duration}, f) {
  if (approach != null) {
    if (f < 0.4) {
      target = approach;
      duration *= .4;
      f /= 0.4;
    } else {
      from = approach;
      duration *= .6;
      f = (f - 0.4) / 0.6;
    }
  }
  return {from, target, duration, f};
}
