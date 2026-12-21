"use strict";

// Each slot has one visible digit and one incoming digit. During a fast scrub,
// sample the latest target at each crossing instead of queuing skipped minutes.
function rollingReadout(element, reduced) {
  let value, slots, frame, previous, direction, rate;
  const moving = new Set();

  function settle(slot) {
    slot.strip.textContent = slot.target;
    slot.strip.removeAttribute("data-next");
    slot.strip.style.transform = "";
    slot.strip.style.removeProperty("--smear");
    slot.progress = 0;
    moving.delete(slot);
  }

  function begin(slot) {
    slot.direction = direction;
    slot.next = slot.target;
    slot.strip.dataset.next = slot.next;
    slot.strip.style.setProperty("--incoming", direction * 100 + "%");
  }

  function tick(now) {
    frame = 0;
    const dt = Math.max(0, now - previous);
    previous = now;
    for (const slot of moving) {
      if (reduced.matches || dt > 500) {
        settle(slot);
        continue;
      }
      const strip = slot.strip;
      if (!slot.progress) begin(slot);
      // Time is in simulated seconds per real second. A single minute
      // rollover remains sharp, even at the normal minute boundary.
      const speed = Math.min(1, Math.log1p(Math.max(0, Math.abs(rate) - 1) / 240) / 6);
      const blur = Math.max(0, (speed - 0.15) / 0.85);
      slot.progress += dt / (360 - speed * 290);
      if (slot.progress >= 1) {
        if (slot.next === slot.target) {
          settle(slot);
          continue;
        }
        strip.textContent = slot.next;
        slot.progress %= 1;
        begin(slot);
      }
      const p = slot.progress;
      const eased = p + (p * p * (3 - 2 * p) - p) * (1 - speed);
      strip.style.transform = `translateY(${-slot.direction * eased * 100}%)`;
      const amount = blur * (slot.next === slot.target ? Math.sin(Math.PI * p) : 1);
      // Blur the glyphs only. Filtering a clipped box can draw pink seams on iOS.
      if (amount > .01) strip.style.setProperty("--smear", (amount * .105).toFixed(3) + "em");
      else strip.style.removeProperty("--smear");
    }
    if (moving.size) frame = requestAnimationFrame(tick);
  }

  return (text, velocity, label = text) => {
    if (value === text) return;
    element.setAttribute("aria-label", label);
    direction = Math.sign(velocity) || 1;
    rate = velocity;
    // Reuse columns from the right when a sign or a leading digit changes.
    if (!slots || value.length !== text.length || value.replace(/\d/g, "#") !== text.replace(/\d/g, "#")) {
      const old = slots ?? [];
      moving.clear();
      element.replaceChildren();
      slots = Array.from(text, (digit, i) => {
        if (!/\d/.test(digit)) {
          element.append(digit);
          return null;
        }
        const existing = old[i + old.length - text.length];
        if (existing) {
          element.append(existing.box);
          if (existing.progress || existing.strip.textContent !== digit) moving.add(existing);
          return existing;
        }
        const box = document.createElement("span");
        const strip = document.createElement("span");
        box.className = "clockDigit";
        box.setAttribute("aria-hidden", "true");
        strip.textContent = digit;
        box.append(strip);
        element.append(box);
        return {box, strip, progress: 0, target: digit};
      });
    }
    slots.forEach((slot, i) => {
      if (!slot || slot.target === text[i]) return;
      slot.target = text[i];
      if (reduced.matches || (!slot.progress && slot.strip.textContent === slot.target)) settle(slot);
      else moving.add(slot);
    });
    value = text;
    if (!frame && moving.size) {
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };
}
