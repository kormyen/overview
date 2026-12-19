"use strict";

// The two annual peak windows are hints, not predictions of individual meteors.
function meteorWindow(date, latitude, longitude) {
  const month = date.getUTCMonth() + 1,
    day = date.getUTCDate();
  let ra, dec;
  if (month === 8 && day >= 11 && day <= 13)
    [ra, dec] = [3.2, 58]; // Perseids
  else if (month === 12 && day >= 13 && day <= 15)
    [ra, dec] = [7.5, 33]; // Geminids
  else return false;
  const observer = new Astronomy.Observer(latitude, longitude, 0);
  return Astronomy.Horizon(date, observer, ra, dec).altitude > 0;
}

class SkyEvents {
  eclipse(clock, lat, lon, phase, day) {
    const date = clock.currentDate;
    if (clock.currentYear < 1600 || clock.currentYear > 2400) return null;
    // Skip the expensive searches except near a new or full Moon.
    if (day ? Math.min(phase, 1 - phase) > 0.04 : Math.abs(phase - 0.5) > 0.04) return null;
    const key = [clock.day, clock.zone, lat, lon, day].join("/");
    if (this.key !== key) {
      const start = new Date(+clock.noon - DAY_MS);
      this.key = key;
      this.eclipseInfo = day
        ? Astronomy.SearchLocalSolarEclipse(start, new Astronomy.Observer(lat, lon, 0))
        : Astronomy.SearchLunarEclipse(start);
    }
    const e = this.eclipseInfo;
    if (
      day &&
      date >= e.partial_begin.time.date &&
      date <= e.partial_end.time.date &&
      SunCalc.getPosition(date, lat, lon).altitude > 0
    )
      return "eclipse";
    if (
      !day &&
      e.sd_total > 0 &&
      Math.abs(date - e.peak.date) <= 60000 * e.sd_total &&
      SunCalc.getMoonPosition(date, lat, lon).altitude > 0
    )
      return "blood";
    return null;
  }

  current(clock, lat, lon, bands, forecast, now) {
    const band = bands[3],
      t = clock.currentDayPercentage * 1440;
    const { day } = sunlightAt(band, t);
    const moonPhase = SunCalc.getMoonIllumination(clock.currentDate).phase;
    const hours = forecast.day(clock, now);
    const layers = weatherLayers(settings.weather.value ? hours : [], band);
    const row = hours[Math.floor(t / 60)];
    let kind = settings.weather.value ? weatherKind(row) : "clear";
    if (settings.events.value) {
      const eclipse = this.eclipse(clock, lat, lon, moonPhase, day);
      if (eclipse) kind = eclipse;
      else if (!day && (row?.cloud ?? 0) < 75) {
        if (forecast.auroraAt(clock, lat, lon)) kind = "aurora";
        else if (meteorWindow(clock.currentDate, lat, lon)) kind = "meteors";
      }
    }
    return { band, bands, t, kind, moonPhase, hours, layers };
  }
}
