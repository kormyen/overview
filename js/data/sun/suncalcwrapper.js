"use strict";

function SunCalcWrapper() {
  this.updateGregorian = (clock, lat, lon) => {
    const key = [clock.day, clock.zone, clock.solarOffset, lat, lon].join("/");
    if (this.key === key) return;
    const times = SunCalc.getTimes(clock.noon, lat, lon);
    const fraction = date => dayFraction(clock.solarOffset == null ? wallTime(date, clock.zone)
      : new Date(+date + clock.solarOffset * 60000));
    const altitude = SunCalc.getPosition(times.solarNoon, lat, lon).altitude * 180 / Math.PI;
    this.result = [
      ["nightEnd", "night", -18, .95],
      ["nauticalDawn", "nauticalDusk", -12, .85],
      ["dawn", "dusk", -6, .75],
      ["sunrise", "sunset", -.833, .2],
      ["sunriseEnd", "sunsetStart", -.3, .4],
      ["goldenHourEnd", "goldenHour", 6, .5]
    ].map(([start, end, threshold, shade]) => {
      const rise = fraction(times[start]), set = fraction(times[end]);
      const missing = !Number.isFinite(rise + set);
      return {rise, set, shade, full: missing && altitude > threshold, missing};
    });
    this.key = key;
  };
}
