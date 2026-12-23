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

function solarTrack(band) {
  const length = band.missing ? (band.full ? 1440 : 0) : ((band.set - band.rise + 1) % 1) * 1440;
  return {
    centre: band.missing ? 720 : band.rise * 1440 + length / 2, length,
    riseDot: Number(!band.missing), setDot: Number(!band.missing)
  };
}

// Intersect the unwrapped lunar track with the nights on either side of
// sunrise. Keep the original endpoints for dots, including those in daylight.
function nightSegments(moon, sun) {
  if (!moon.length || sun.length >= 1440) return [];
  const rise = moon.centre - moon.length / 2, set = rise + moon.length;
  if (!sun.length) return [[rise, set]];
  const sunset = sun.centre + sun.length / 2;
  const first = sunset + Math.floor((rise - sunset) / 1440) * 1440;
  const segments = [];
  for (const start of [first, first + 1440]) {
    const lower = Math.max(rise, start);
    const upper = Math.min(set, start + (1440 - sun.length));
    if (lower < upper) segments.push([lower, upper]);
  }
  return segments;
}

function arcDelta(from, to) {
  const delta = to - from;
  return delta - 1440 * Math.round(delta / 1440);
}

function interpolateTrack(from, to, f) {
  // A full or empty track has no visible centre. Grow or shrink in place.
  const fixed = track => track.length === 0 || track.length === 1440;
  const centre = fixed(from) ? to.centre : fixed(to) ? from.centre :
    from.centre + arcDelta(from.centre, to.centre) * f;
  return {
    centre,
    length: from.length + (to.length - from.length) * f,
    riseDot: from.riseDot + (to.riseDot - from.riseDot) * f,
    setDot: from.setDot + (to.setDot - from.setDot) * f
  };
}

function dailyTracks(band, moon) {
  // A long local day can have an extra rise or set.
  return {sun: solarTrack(band), moons: [lunarTrack(moon), lunarTrack(moon, 1)]};
}

// Sample the selected instant between local noons, including 23/25-hour days.
// Cache the astronomical calculations, never the interpolated positions.
class DialTracks {
  at(clock, scene) {
    if (scene.example) return dailyTracks(scene.band, scene.moon);
    const direction = clock.currentDate < clock.noon ? -1 : 1;
    const {lat, lon} = scene;
    const key = [clock.day, clock.zone, clock.solarOffset, lat, lon, direction].join("/");
    if (this.key !== key) {
      const guess = new Date(+clock.noon + direction * DAY_MS);
      const day = clock.day + direction;
      const noon = clock.solarOffset == null
        ? new Date(+guess + ((day + .5) * DAY_MS - wallTime(guess, clock.zone)))
        : new Date((day + .5) * DAY_MS - clock.solarOffset * 60000);
      const adjacent = {day, noon, zone: clock.zone, solarOffset: clock.solarOffset};
      const sun = new SunCalcWrapper();
      sun.updateGregorian(adjacent, lat, lon);
      this.today = dailyTracks(scene.band, scene.moon);
      this.other = dailyTracks(sun.result[3], moonWindow(adjacent, lat, lon));
      this.interval = noon - clock.noon;
      this.key = key;
    }
    const f = (clock.currentDate - clock.noon) / this.interval;
    return {
      sun: interpolateTrack(this.today.sun, this.other.sun, f),
      moons: this.today.moons.map((track, i) => interpolateTrack(track, this.other.moons[i], f))
    };
  }
}
