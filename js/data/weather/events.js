"use strict";

// Annual peak windows are hints, not predictions of individual meteors.
const showers = [
  {name: "Perseids", month: 7, start: 11, ra: 3.2, dec: 58},
  {name: "Geminids", month: 11, start: 13, ra: 7.5, dec: 33}
];

function meteorWindow(date, latitude, longitude) {
  const shower = showers.find(s => date.getUTCMonth() === s.month &&
    date.getUTCDate() >= s.start && date.getUTCDate() < s.start + 3);
  if (!shower) return false;
  const observer = new Astronomy.Observer(latitude, longitude, 0);
  return Astronomy.Horizon(date, observer, shower.ra, shower.dec).altitude > 0;
}

// SunCalc returns crossings for a UTC day. Keep only those on the dial's
// local date, including days with just one crossing or continuous daylight.
function moonWindow(clock, lat, lon) {
  const crossings = [];
  for (const delta of [-1, 0, 1]) {
    const times = SunCalc.getMoonTimes(new Date((clock.day + delta) * DAY_MS), lat, lon, true);
    for (const type of ["rise", "set"]) {
      if (!times[type]) continue;
      const wall = clock.solarOffset == null ? wallTime(times[type], clock.zone)
        : new Date(+times[type] + clock.solarOffset * 60000);
      if (Math.floor(+wall / DAY_MS) === clock.day)
        crossings.push({type, minute: dayFraction(wall) * 1440});
    }
  }
  crossings.sort((a, b) => a.minute - b.minute);
  const spans = [];
  let start = crossings.length
    ? (crossings[0].type === "set" ? 0 : null)
    : (SunCalc.getMoonPosition(clock.noon, lat, lon).altitude > .133 * Math.PI / 180 ? 0 : null);
  for (const {type, minute} of crossings) {
    if (type === "rise") start = minute;
    else {
      if (start != null) spans.push([start, minute]);
      start = null;
    }
  }
  if (start != null) spans.push([start, 1440]);
  return {crossings, spans};
}

class SkyEvents {
  eclipse(clock, lat, lon, phase, day) {
    const date = clock.currentDate;
    if (clock.currentYear < 1600 || clock.currentYear > 2400) return null;
    // Skip the expensive searches except near a new or full Moon.
    if (day ? Math.min(phase, 1 - phase) > 0.04 : Math.abs(phase - 0.5) > 0.04) return null;
    const key = [clock.day, clock.zone, clock.solarOffset, lat, lon, day].join("/");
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
      Math.abs(date - e.peak.date) <= 60000 * e.sd_partial &&
      SunCalc.getMoonPosition(date, lat, lon).altitude > 0
    )
      return "blood";
    return null;
  }

  current(clock, lat, lon, bands, forecast, now, {mapMode = false, locating = false} = {}) {
    const band = bands[3],
      t = clock.currentDayPercentage * 1440;
    const { day } = sunlightAt(band, t);
    const moonPhase = SunCalc.getMoonIllumination(clock.currentDate).phase;
    const dayKey = [clock.day, clock.zone, clock.solarOffset, lat, lon].join("/");
    if (this.dayKey !== dayKey) {
      this.moon = moonWindow(clock, lat, lon);
      this.dayKey = dayKey;
    }
    // While the globe moves the feeds still belong to the previous location.
    const time = +clock.currentDate;
    const rows = locating ? null : mapMode ? forecast.weather.rowsAt(now, time)
      : forecast.displayWeather(clock, now, lat, lon);
    const simulatedWeather = !!rows && rows !== forecast.weather.data;
    let hours = forecast.day(clock, now, rows);
    let daily = forecast.daily;
    // Only the first view can introduce a sample shower. Never schedule a replacement.
    if (this.introShower === undefined) {
      this.introShower = null;
      if (simulatedWeather && day && settings.weather.value && !clock.offset) {
        const minute = demoRainbowMinute(band, t);
        if (minute >= t) this.introShower = {key: dayKey, minute};
      }
    }
    if (this.introShower && (this.introShower.key !== dayKey || !simulatedWeather ||
        !day || !settings.weather.value || t >= this.introShower.minute + 5)) {
      this.introShower = null;
    }
    const bow = this.introShower?.minute;
    let shower;
    if (bow != null) {
      // Copy only the shower hour. Never write the demo into a saved forecast.
      const h = Math.floor((bow + 1439) % 1440 / 60);
      hours = hours.slice();
      shower = {...hours[h], rain: Math.max(2.5, hours[h]?.rain ?? 0)};
      hours[h] = shower;
      if (daily?.rainHigh != null) daily = {...daily, rainHigh: Math.max(daily.rainHigh, hours[h].rain)};
    }
    const {windHours, intervals, cloudLayers, cloudStart, cloudFraction} = mapMode ? {} : forecast.upcoming(clock, now, rows);
    const clockWeather = !mapMode && settings.weather.value;
    const layers = clockWeather ? dialWeather(intervals, time, shower) : weatherLayers([]);
    // Colour follows the current weather, independent of the forecast dial.
    const previousHour = t < 30 ? intervals?.find(row => row.minute >= 1380 && row.time < time) : null;
    const nextHour = t >= 1410 ? intervals?.find(row => row.minute < 60 && row.time > time) : null;
    // A forecast hour can start halfway through a local clock hour.
    const row = mapMode && rows ? forecastHour(rows, Math.floor((time - rows[0].time) / HOUR_MS))
      : hours[Math.floor(t / 60)];
    let kind = clockWeather ? weatherKind(row) : "clear";
    let shadow, rainbowStrength, rainbowTimes;
    if (settings.weather.value) {
      const rainbows = clockWeather && rows ? forecast.rainbows(clock, now, lat, lon) : [];
      if (bow == null) rainbowTimes = rainbows.map(event => event.time);
      layers.rainbows = rainbows.map(event => event.minute);
      rainbowStrength = rainbows.map(event => rainbowOpacity((clock.currentDate - event.time) / 60000));
      if (bow != null) {
        layers.rainbows = [bow];
        rainbowStrength = [.9 * (t <= bow ? 1 : rainbowOpacity(t - bow))];
      }
      const eclipse = this.eclipse(clock, lat, lon, moonPhase, day);
      if (eclipse) {
        kind = eclipse;
        shadow = eclipseShadow(this.eclipseInfo, day, +clock.currentDate);
      }
      else if (rainbows.some(({time}, i) => clock.currentDate >= time && rainbowStrength[i] > 0))
        kind = "rainbow";
      else if (clockWeather && !day && (row?.cloud ?? 0) < 75) {
        if (now < forecast.aurora.expires && forecast.auroraAt(clock, lat, lon)) kind = "aurora";
        else if (meteorWindow(clock.currentDate, lat, lon)) kind = "meteors";
      }
    }
    const uv = uvAt(rows, time);
    const marine = forecast.marine;
    const liveSea = locating ? null : mapMode ? marine.rowsAt(now, time)
      : marine.usable(now) ? marine.data : null;
    // A fresh feed can still be out of range when the visitor moves the clock.
    // Keep an empty inland result distinct from an unavailable forecast.
    const sampleSea = !mapMode && !!settings.waves?.value && (liveSea?.length
      ? time < liveSea[0].time || time > liveSea.at(-1).time
      : !liveSea && (simulatedWeather || (marine.url && (forecast.city || marine.failed || !!marine.data))));
    const marineRows = sampleSea ? forecast.sampleWeather(clock, lat, lon) : liveSea;
    return { band, bands, t, kind, shadow, rainbowStrength, rainbowTimes, moonPhase, moon: this.moon, hours, previousHour, nextHour, windHours, layers,
      simulated: !!sampleSea || simulatedWeather,
      daily, readingHour: row, temperature: instantAt(rows, time, "temperature"),
      visibility: instantAt(rows, time, "visibility"),
      uv, waves: mapMode ? null : forecast.waves(clock, now, marineRows),
      saved: (!!rows && forecast.weather.saved(now)) || (!!liveSea && marine.saved(now)),
      marineRows,
      cloudLayers: settings.weather.value ? cloudLayers : layers,
      cloudStart: settings.weather.value ? cloudStart : null, cloudFraction, lat, lon };
  }
}

// Use local contact times. The path angle is illustrative on the small dial.
function eclipseShadow(e, solar, time) {
  const peak = solar ? +e.peak.time.date : +e.peak.date;
  const before = time < peak;
  const span = solar
    ? Math.abs((before ? e.partial_begin : e.partial_end).time.date - peak)
    : e.sd_partial * 60000;
  const inner = solar
    ? Math.abs(((before ? e.total_begin : e.total_end)?.time.date ?? peak) - peak)
    : e.sd_total * 60000;
  return shadowGeometry(solar, (time - peak) / span, inner / span, e.kind, e.obscuration);
}

function shadowGeometry(solar, phase, inner, kind, obscuration) {
  const t = Math.min(1, Math.abs(phase));
  if (!solar) {
    const edge = Math.min(1, (1 - t) / (1 - inner));
    return {phase, amount: skyEase(edge), edge};
  }
  // Recover the closest separation of equal apparent discs from the covered area.
  let offset = 0;
  if (kind === "partial") {
    let lo = 0, hi = 1;
    for (let i = 0; i < 14; i++) {
      const x = (lo + hi) / 2;
      const area = 2 * (Math.acos(x) - x * Math.sqrt(1 - x * x)) / Math.PI;
      if (area > obscuration) lo = x;
      else hi = x;
    }
    offset = lo + hi;
  }
  const ratio = kind === "annular" ? Math.sqrt(obscuration) : kind === "total" ? 1.035 : 1;
  const limit = Math.abs(1 - ratio);
  const x = t < inner ? limit * t / inner :
    limit + (Math.sqrt((1 + ratio) ** 2 - offset ** 2) - limit) * (t - inner) / (1 - inner);
  const amount = obscuration * (1 - skyEase((t - inner) / (1 - inner)));
  // Keep totality black from second to third contact, with a soft approach.
  const blackout = kind === "total" ? 1 - skyEase((t - inner) / .14) : 0;
  return {phase, amount, x: Math.sign(phase) * x, y: offset, ratio, kind, blackout};
}

// Keep the shower fixed on the dial until its rainbow passes. Near sunset
// keep the last rainbow in daylight, including when daylight spans midnight.
function demoRainbowMinute(band, t) {
  const rise = band.missing ? 0 : band.rise * 1440;
  const duration = band.missing ? 1440 : (band.set * 1440 - rise + 1440) % 1440;
  const elapsed = (t - rise + 1440) % 1440;
  const first = Math.ceil(rise / 60) * 60 + 120;
  const next = first + 180 * Math.max(0, Math.floor((rise + elapsed - first) / 180) + 1);
  return Math.min(next, Math.max(rise, Math.ceil(rise + duration) - 1)) % 1440;
}
