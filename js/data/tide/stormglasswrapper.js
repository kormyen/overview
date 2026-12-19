"use strict";

// Keep only genuine extrema in storage. Estimates are generated on demand.
class TideSeries {
  constructor(data) {
    this.events = data.map(({time, height, type}) => ({
      time: /(?:Z|[+-]\d{2}:?\d{2})$/i.test(time) ? Date.parse(time) : NaN, height, type
    })).sort((a, b) => a.time - b.time);
    const events = this.events;
    if (events.length < 2 || events.some((e, i) =>
      !Number.isFinite(e.time) || !Number.isFinite(e.height) || !["high", "low"].includes(e.type) ||
      (i && e.time <= events[i - 1].time))) throw new Error("Invalid tide data");
    this.first = events[0];
    this.last = events.at(-1);
    this.interval = (this.last.time - this.first.time) / (events.length - 1);
    this.min = Math.min(...events.map(e => e.height));
    this.max = Math.max(...events.map(e => e.height));
    this.mean = {};
    for (const type of ["high", "low"]) {
      const group = events.filter(e => e.type === type);
      if (!group.length) throw new Error("Missing tide extrema");
      this.mean[type] = group.reduce((sum, e) => sum + e.height, 0) / group.length;
    }
  }

  event(index) {
    if (this.events[index]) return this.events[index];
    const base = index < 0 ? this.first : this.last;
    const steps = index < 0 ? index : index - this.events.length + 1;
    const type = steps % 2 ? (base.type === "high" ? "low" : "high") : base.type;
    return {time: base.time + steps * this.interval, type, height: this.mean[type], estimated: true};
  }

  next(time) {
    if (time < this.first.time) return Math.floor((time - this.first.time) / this.interval) + 1;
    if (time >= this.last.time) return this.events.length + Math.floor((time - this.last.time) / this.interval);
    return this.events.findIndex(e => e.time > time);
  }

  height(time) {
    const i = this.next(time);
    const a = this.event(i - 1), b = this.event(i);
    const progress = (time - a.time) / (b.time - a.time);
    return a.height + (b.height - a.height) * (1 - Math.cos(Math.PI * progress)) / 2;
  }

  covers(time) {
    return time >= this.first.time - 365 * DAY_MS && time <= this.last.time + 365 * DAY_MS;
  }

  estimated(time) {
    return time < this.first.time || time > this.last.time;
  }
}

class StormglassWrapper {
  updateTides(lat, lon, key, now = Date.now()) {
    const location = [Number(lat), Number(lon)].join(",");
    if (location !== this.location || key !== this.key) {
      this.controller?.abort();
      this.controller = null;
      this.key = key;
      this.location = location;
      this.result = null;
      this.retryAt = 0;
      this.status = "";
      if (!key) return;
      try {
        const cached = JSON.parse(localStorage.getItem(globals.STORAGE_DATA_TIDE));
        if (cached?.location === location) {
          this.result = new TideSeries(cached.data);
          this.retryAt = Math.min(cached.fetched + DAY_MS, this.result.last.time);
        }
      } catch { /* Ignore malformed or inaccessible cache. */ }
    }
    if (!key || this.controller || now < this.retryAt) return;
    return this.request(lat, lon, key, now);
  }

  async request(lat, lon, key, now) {
    const controller = this.controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    this.status = "Updating tides…";
    const date = days => new Date(now + days * DAY_MS).toISOString().slice(0, 10);
    const query = new URLSearchParams({lat, lng: lon, start: date(-1), end: date(6)});
    try {
      const response = await fetch("https://api.stormglass.io/v2/tide/extremes/point?" + query, {
        headers: {Authorization: key}, signal: controller.signal
      });
      if (!response.ok) throw new Error(String(response.status));
      const {data} = await response.json();
      if (controller !== this.controller) return;
      const series = new TideSeries(data);
      if (series.first.time > now || series.last.time <= now) throw new Error("Expired forecast");
      this.result = series;
      this.retryAt = Math.min(now + DAY_MS, series.last.time);
      this.status = "";
      try {
        localStorage.setItem(globals.STORAGE_DATA_TIDE, JSON.stringify({location: this.location, fetched: now, data}));
      } catch { /* Keep the current forecast in memory. */ }
    } catch (error) {
      if (controller !== this.controller) return;
      this.status = ["401", "403"].includes(error.message) ? "Check your Stormglass API key." :
        error.message === "429" ? "Stormglass request limit reached." : "Tide update failed. Will retry later.";
      this.retryAt = now + (error.message === "429" ? DAY_MS : 3600000);
    } finally {
      clearTimeout(timeout);
      if (controller === this.controller) this.controller = null;
    }
  }
}
