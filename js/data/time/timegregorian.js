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

function dayFraction(wall) {
  return ((+wall % DAY_MS + DAY_MS) % DAY_MS) / DAY_MS;
}

function TimeGregorian(start) {
  this.offset = +start - Date.now();
  this.update = (zone, now = Date.now()) => {
    this.currentDate = new Date(now + this.offset);
    const wall = wallTime(this.currentDate, zone);
    this.currentDayPercentage = dayFraction(wall);
    const day = Math.floor(+wall / DAY_MS);
    if (day === this.day && zone === this.zone) return;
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
    const guess = new Date(noon + (+this.currentDate - wall));
    this.noon = new Date(+guess + (noon - wallTime(guess, zone)));
  };
  this.update();
}
