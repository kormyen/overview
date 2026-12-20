"use strict";

function skyTimeline(start, lat, lon) {
  const end = new Date(start);
  end.setUTCFullYear(end.getUTCFullYear() + 5);
  const observer = new Astronomy.Observer(lat, lon, 0);
  const entries = [];
  for (let year = new Date(start).getUTCFullYear(); year <= end.getUTCFullYear(); year++) {
    for (const shower of showers) {
      const first = Date.UTC(year, shower.month, shower.start);
      // Pick one dark hour per shower, with the radiant high above the horizon.
      let best = 0, time;
      for (let h = 0; h < 72; h++) {
        const t = first + h * HOUR_MS;
        if (t <= start || t >= end) continue;
        const date = new Date(t);
        if (SunCalc.getPosition(date, lat, lon).altitude > -0.18) continue;
        const altitude = Astronomy.Horizon(date, observer, shower.ra, shower.dec).altitude;
        const score = altitude * (1 - Math.abs(h - 36) / 100);
        if (score > best) {
          best = score;
          time = t;
        }
      }
      if (time) entries.push({time, label: shower.name, detail: "Meteor shower · estimated"});
    }
  }

  // Search from before the selected time to include eclipses already in progress.
  const first = new Date(Math.max(Date.UTC(1600, 0), start - DAY_MS));
  const until = Math.min(+end, Date.UTC(2401, 0));
  if (+first >= until) return entries;
  for (const solar of [true, false]) {
    let e = solar ? Astronomy.SearchLocalSolarEclipse(first, observer) : Astronomy.SearchLunarEclipse(first);
    while (true) {
      const peak = solar ? +e.peak.time.date : +e.peak.date;
      if (peak - DAY_MS >= until) break;
      const begin = solar ? +e.partial_begin.time.date : peak - e.sd_total * 60000;
      const finish = solar ? +e.partial_end.time.date : peak + e.sd_total * 60000;
      // If the peak is below the horizon, use the nearest visible minute.
      for (let d = 0; peak - d >= begin || peak + d <= finish; d += 60000) {
        const time = [peak - d, peak + d].find(t => {
          if (t <= start || t >= until || t < begin || t > finish || (!solar && !e.sd_total)) return false;
          const date = new Date(t);
          const sun = SunCalc.getPosition(date, lat, lon).altitude;
          return solar ? sun > 0 : sun < -0.016 && SunCalc.getMoonPosition(date, lat, lon).altitude > 0;
        });
        if (time) {
          const contact = solar ? begin : peak - e.sd_partial * 60000;
          entries.push({time, contact, label: solar ? "Solar eclipse" : "Blood moon",
            detail: solar ? e.kind[0].toUpperCase() + e.kind.slice(1) + " · local view" : "Total lunar eclipse"});
          break;
        }
      }
      e = solar ? Astronomy.NextLocalSolarEclipse(e.peak.time, observer) : Astronomy.NextLunarEclipse(e.peak);
    }
  }
  return entries;
}

function forecastTimeline(forecast, start, lat, lon, now) {
  const entries = [];
  let lastStorm;
  if (now < forecast.weather.expires) {
    const rows = forecast.weather.data || [];
    for (const row of rainbowWindows(rows, lat, lon)) {
      if (row.time >= start)
        entries.push({time: row.time, label: "Possible rainbow", detail: "Low Sun and showers · estimate"});
    }
    for (const row of rows) {
      if (row.time + HOUR_MS <= start || weatherKind(row) !== "storm") continue;
      if (row.time - lastStorm !== HOUR_MS)
        entries.push({time: Math.max(row.time, start), label: "Thunderstorm", detail: "Hourly forecast"});
      lastStorm = row.time;
    }
  }
  const time = forecast.aurora.data?.time;
  if (time >= start && now < forecast.aurora.expires &&
      forecast.auroraAt({currentDate: new Date(time)}, lat, lon) &&
      SunCalc.getPosition(new Date(time), lat, lon).altitude < -0.016)
    entries.push({time, label: "Aurora", detail: "Local forecast"});
  return entries;
}
