"use strict";

const DAY_MS = 86400000;

// UTC fields on the returned date represent wall time, never an instant.
function wallTime(date, zone) {
  if (!Number.isFinite(+date)) return new Date(NaN);
  if (wallTime.zone !== zone || !wallTime.format) {
    wallTime.format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23"
    });
    wallTime.zone = zone;
  }
  const parts = {};
  for (const part of wallTime.format.formatToParts(date)) parts[part.type] = +part.value;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day,
    parts.hour, parts.minute, parts.second, date.getUTCMilliseconds()));
}

// Keep local clock time across month boundaries. Clamp the day before
// resolving the destination offset so January 31 cannot overflow into March.
function shiftMonth(time, direction, zone) {
  const wall = wallTime(new Date(time), zone);
  const day = wall.getUTCDate();
  wall.setUTCMonth(wall.getUTCMonth() + direction + 1, 0);
  wall.setUTCDate(Math.min(day, wall.getUTCDate()));
  // Try the offsets on both sides of a possible daylight-saving change.
  // Use the earlier instant for repeated times and advance through gaps.
  const candidates = [-DAY_MS, DAY_MS].map(delta => {
    const probe = +wall + delta;
    const instant = +wall + probe - wallTime(new Date(probe), zone);
    return {instant, error: wallTime(new Date(instant), zone) - wall};
  });
  return (candidates.find(c => !c.error) ?? candidates.find(c => c.error > 0)).instant;
}

function dayFraction(wall) {
  return ((+wall % DAY_MS + DAY_MS) % DAY_MS) / DAY_MS;
}

function clockWallAt(clock, date) {
  if (clock.solarOffset == null) return wallTime(date, clock.zone);
  return new Date(+date + clock.solarOffset * 60000);
}

function clockWall(clock) {
  return clockWallAt(clock, clock.currentDate);
}

function TimeGregorian(start) {
  this.offset = +start - Date.now();
  this.solarOffset = null;
  this.update = (zone, now = Date.now(), solarOffset = null) => {
    this.currentDate = new Date(now + this.offset);
    this.solarOffset = solarOffset;
    const wall = solarOffset == null ? wallTime(this.currentDate, zone)
      : new Date(+this.currentDate + solarOffset * 60000);
    this.currentDayPercentage = dayFraction(wall);
    const day = Math.floor(+wall / DAY_MS);
    if (day === this.day && zone === this.zone && solarOffset === this.appliedOffset) return;
    this.appliedOffset = solarOffset;
    this.day = day;
    this.zone = zone;
    this.currentMonth = wall.getUTCMonth();
    const year = wall.getUTCFullYear();
    this.currentDaysIntoYear = day - Date.UTC(year, 0, 1) / DAY_MS + 1;
    if (this.currentYear !== year) {
      this.currentYear = year;
      this.currentYearsTotalDays = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS;
      this.currentYearsDaysPerMonth = Array.from({length: 12}, (_, i) =>
        new Date(Date.UTC(year, i + 1, 0)).getUTCDate());
    }
    // Resolve noon with the offset at noon, even on a daylight saving transition.
    const noon = day * DAY_MS + DAY_MS / 2;
    if (solarOffset == null) {
      const guess = new Date(noon + (+this.currentDate - wall));
      this.noon = new Date(+guess + (noon - wallTime(guess, zone)));
    } else this.noon = new Date(noon - solarOffset * 60000);
  };
  this.update();
}
