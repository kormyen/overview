"use strict";

class WindRibbons {
  slots = [];

  update(hours, now, instant, travelling = false) {
    // During a jump, a new direction can arrive every frame. Include the
    // elapsed frame in the blend so repeated changes never freeze a ribbon.
    const duration = travelling ? 90 : 420;
    const elapsed = Math.min(duration / 2, Math.max(0, now - (this.lastUpdate ?? now)));
    this.lastUpdate = now;
    this.active = false;
    return hours.map((row, i) => {
      const speed = row?.from == null ? 0 : row.speed || 0;
      const from = row?.from ?? 0;
      let slot = this.slots[i];
      if (!slot || instant) {
        this.slots[i] = { speed, from, value: { speed, from }, start: -Infinity, duration };
        return this.slots[i].value;
      }
      if (slot.speed !== speed || slot.from !== from ||
          (slot.duration > duration && now - slot.start < slot.duration)) {
        const old = slot.value;
        const angle = old.speed ? old.from : from;
        const turn = speed ? ((from - angle + 540) % 360) - 180 : 0;
        slot = this.slots[i] = { speed, from, old, angle, turn,
          start: travelling ? now - elapsed : now, duration };
      }
      const f = Math.min(1, (now - slot.start) / slot.duration);
      if (f === 1) return slot.value = { speed, from };
      this.active = true;
      const blend = f * f * (3 - 2 * f);
      return slot.value = {
        from: (slot.angle + slot.turn * blend + 360) % 360,
        speed: slot.old.speed + (speed - slot.old.speed) * blend
      };
    });
  }
}
