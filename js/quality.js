"use strict";

// Count consecutive browser callbacks, including skipped ambient frames.
// Never count idle timers, hidden tabs or a deliberate Settings pause.
class RenderQuality {
  level = 0;
  steps = [];
  effects = {clouds: 0, weather: 0, rain: 0, snow: 0, stars: 0, wind: 0};
  costs = {};
  recovery = 12;
  focused = true;
  paused = false;
  retryDelay = 15000;
  interval = 1000 / 60;

  constructor(mode = "Automatic") {
    this.mode = mode;
    this.automatic = mode === "Automatic";
    this.reset();
  }

  get light() { return this.mode === "Medium" || this.level === 4; }

  useLight(now) {
    // Retain the existing recovery steps for a gradual return to full motion.
    while (!this.light) this.adjust(1, now);
    this.reset();
  }

  reset() {
    this.skipped = 0;
    this.last = this.ready = this.next = null;
    this.slow = this.smooth = this.severe = 0;
    this.window = [];
    this.retrySlowFrames = 0;
  }

  setFocused(focused, now) {
    if (focused === this.focused) return;
    this.focused = focused;
    this.reset();
    // Test motion again on return, without discarding earlier effect reductions.
    if (focused && this.paused) {
      this.paused = false;
      this.retryAt = now;
    }
  }

  record(cost, total) {
    if (!this.automatic || !this.focused) return;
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
    // A smaller effect can help immediately. Keep counting consecutive
    // slow windows across that change until the frame rate recovers.
    if (this.severe) this.slow = this.smooth = 0;
    else this.reset();
  }

  pause(now) {
    this.paused = true;
    this.retryAt = now + this.retryDelay;
    this.retryDelay = Math.min(120000, this.retryDelay * 2);
    this.reset();
  }

  sample(now, ambient = true, continuous = false) {
    if (!this.automatic || !this.focused) return;
    // A static clock cannot measure animation cost. Try real motion briefly,
    // then wait longer between attempts on consistently slow devices.
    if (this.paused) {
      if (now < this.retryAt || !ambient) return;
      this.paused = false;
      this.reset();
    }
    const dt = now - (this.last ?? now);
    if (this.last == null || (!continuous && dt > 500)) {
      this.reset();
      this.ready = now + 1000;
      this.start = this.ready;
    }
    this.last = now;
    // The first step out of lightweight mode redraws the complete sky.
    // Abort a failed retry during warm-up instead of waiting three seconds.
    if (this.level === 3 && now - this.restored < 1500) {
      this.retrySlowFrames = ambient && dt > 50.01 ? this.retrySlowFrames + 1 : 0;
      if (this.retrySlowFrames >= 3) {
        this.useLight(now);
        return;
      }
    }
    if (!ambient) this.severe = 0;
    if (now < this.ready || dt <= 0) {
      this.skipped = 0;
      return;
    }
    this.window.push(dt);
    if (now - this.start < 500) return;
    // Count displayed frames for the 20 FPS floor, but use every callback
    // below to detect spare capacity while the 30 FPS limit is active.
    const rendered = this.window.length - this.skipped;
    const frameTime = (now - this.start) / Math.max(1, rendered);
    this.skipped = 0;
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
    this.severe = ambient && (this.light ? frameTime : mean) > 50.01 ? this.severe + 1 : 0;
    if (this.severe >= 4) {
      if (this.light) this.pause(now);
      else this.useLight(now);
      return;
    }
    if (this.retryAt && now - this.retryAt >= 10000 && mean < 45) {
      this.retryDelay = 15000;
      this.retryAt = null;
    }
    this.slow = mean > budget * 1.2 || uneven ? this.slow + 1 : 0;
    this.smooth = mean < budget * 1.08 && !uneven ? this.smooth + 1 : 0;
    if (this.slow >= 4 && this.level < 4) this.adjust(1, now);
    else if (this.smooth >= this.recovery && this.level) this.adjust(-1, now);
    else if (!this.level && this.smooth >= 12) this.recovery = 12;
  }

  // Carry the fractional interval forward on displays such as 75 Hz.
  skip(now, ambient, editing = false) {
    if (this.paused || !ambient || (!editing && !this.light)) {
      this.next = null;
      return false;
    }
    if (this.next != null && now < this.next - 1) {
      if (!editing && now >= this.ready) this.skipped++;
      return true;
    }
    this.next = Math.max(this.next ?? now, now - 16) + 1000 / (editing ? 10 : 30);
    return false;
  }
}

// Measure the actual sky behind the loading screen. Ignore the first draw,
// which also builds the initial textures. Stop early on very slow hardware.
class StartupCheck {
  samples = [];

  finished(now, quality) {
    if (!quality.automatic) return true;
    if (this.last == null) {
      this.last = now;
      return false;
    }
    const dt = now - this.last;
    this.last = now;
    if (this.warmAt == null) {
      this.warmAt = now;
      return false;
    }
    this.samples.push(dt);
    const slow = this.samples.filter(ms => ms > 50).length;
    const struggling = slow >= 3 || (slow >= 2 && now - this.warmAt >= 500);
    if (!struggling && this.samples.length < (quality.light ? 6 : 8)) return false;
    if (quality.light) {
      if ((now - this.warmAt) / this.samples.length > 50.01) quality.pause(now);
      else quality.reset();
      return true;
    }
    const median = this.samples.sort((a, b) => a - b)[4];
    const capped = median >= 30 && median < 36 && quality.work < 15;
    if (struggling || (median > 20 && !capped)) {
      quality.useLight(now);
      this.last = this.warmAt = null;
      this.samples = [];
      return false;
    }
    quality.reset();
    return true;
  }
}
