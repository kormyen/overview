"use strict";

// Count consecutive browser callbacks, including skipped ambient frames.
// Never count idle timers, hidden tabs or a deliberate Settings pause.
class RenderQuality {
  level = 0;
  steps = [];
  effects = {clouds: 0, weather: 0, rain: 0, snow: 0, stars: 0, wind: 0};
  costs = {};
  recovery = 12;
  interval = 1000 / 60;

  constructor() {
    this.reset();
  }

  reset() {
    this.last = this.ready = this.next = null;
    this.slow = this.smooth = 0;
    this.window = [];
  }

  record(cost, total) {
    this.work = total;
    for (const name in this.effects) {
      const previous = this.costs[name] ?? 0;
      this.costs[name] = previous + .08 * (Math.min(40, cost[name] ?? 0) - previous);
    }
  }

  adjust(direction, now) {
    if (direction > 0) {
      // Retry less often when the previous increase immediately caused stalls.
      if (now - this.restored < 6000) this.recovery = Math.min(120, this.recovery * 2);
      const limits = {clouds: 2, weather: 1, rain: 1, snow: 1, stars: 1, wind: 1};
      let target, highest = 0;
      for (const name in limits) {
        if (this.effects[name] < limits[name] && this.costs[name] > highest) {
          highest = this.costs[name];
          target = name;
        }
      }
      if (this.level < 3 && target) this.effects[target]++;
      this.steps.push(this.level < 3 ? target : null);
    } else {
      const target = this.steps.pop();
      if (target) this.effects[target]--;
      this.restored = now;
    }
    this.level = this.steps.length;
    this.reset();
  }

  sample(now) {
    const dt = now - (this.last ?? now);
    if (this.last == null || dt > 500) {
      this.reset();
      this.ready = now + 1000;
      this.start = this.ready;
    }
    this.last = now;
    if (now < this.ready || dt <= 0) return;
    this.window.push(dt);
    if (now - this.start < 500) return;
    const samples = this.window.sort((a, b) => a - b);
    this.window = [];
    this.start = now;
    const low = samples[Math.floor(samples.length * .1)];
    const high = samples[Math.floor(samples.length * .9)];
    // A steady 30 Hz callback stream with cheap draws is usually a browser
    // limit. Do not interpret expensive 33 ms draws as a display limit.
    const capped = low > 30 && high < 36 && this.work < 15;
    this.interval = capped ? 1000 / 30 : Math.min(1000 / 60, low);
    const budget = Math.max(1000 / 60, this.interval);
    const mean = samples.reduce((sum, n) => sum + Math.min(n, 80), 0) / samples.length;
    const uneven = samples.length >= 10 && high > budget * 1.5 && high - low > 8;
    this.slow = mean > budget * 1.2 || uneven ? this.slow + 1 : 0;
    this.smooth = mean < budget * 1.08 && !uneven ? this.smooth + 1 : 0;
    if (this.slow >= 4 && this.level < 4) this.adjust(1, now);
    else if (this.smooth >= this.recovery && this.level) this.adjust(-1, now);
    else if (!this.level && this.smooth >= 12) this.recovery = 12;
  }

  // Carry the fractional interval forward on displays such as 75 Hz.
  skip(now, ambient, editing = false) {
    if (!ambient || (!editing && this.level < 4)) {
      this.next = null;
      return false;
    }
    if (this.next != null && now < this.next - 1) return true;
    this.next = Math.max(this.next ?? now, now - 16) + 1000 / (editing ? 10 : 30);
    return false;
  }
}
