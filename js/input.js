"use strict";

function Input(view) {
  const {canvas, timeData} = view;
  const toggle = document.getElementById("settingsToggle");
  const travel = document.getElementById("travel");
  const when = document.getElementById("when");
  const weather = document.getElementById("weatherInfo");
  const info = document.getElementById("tideInfo");
  const now = document.getElementById("now");
  let pointer, start, speed = 0, last = 0, revealUntil = 0, fade;
  let dateFormat, timeFormat, zone;

  function reveal() {
    toggle.classList.remove("idle");
    clearTimeout(fade);
    fade = setTimeout(() => toggle.classList.add("idle"), 3200);
  }
  window.addEventListener("pointermove", reveal);
  window.addEventListener("pointerdown", reveal);
  reveal();

  function stop() {
    pointer = undefined;
    speed = 0;
  }

  function toggleSettings() {
    stop();
    document.activeElement.blur();
    window.dispatchEvent(new CustomEvent("settingsToggled"));
    const open = state.mode === globals.MODE_SETTINGS;
    toggle.setAttribute("aria-expanded", open);
    toggle.setAttribute("aria-label", open ? "Close settings" : "Settings");
    settings.update();
    toggle.blur();
    view.refresh();
    reveal();
  }

  function reset() {
    stop();
    settings.sample.value = "";
    timeData.offset = 0;
    revealUntil = 0;
    view.refresh();
  }

  toggle.addEventListener("click", toggleSettings);
  settings.container.addEventListener("click", () => {
    settings.showSettings();
    settings.update();
    view.refresh();
  });
  // Checkbox changes are committed after the browser dispatches the click.
  settings.container.addEventListener("change", () => {
    settings.showSettings();
    settings.update();
    view.refresh();
  });
  settings.container.addEventListener("input", () => {
    settings.update();
    view.refresh();
  });
  now.addEventListener("click", reset);
  canvas.addEventListener("dblclick", reset);
  window.addEventListener("keydown", event => {
    if (event.repeat) return;
    if (event.key === "Escape") toggleSettings();
    if (event.code === "Space" && state.mode !== globals.MODE_SETTINGS &&
        !event.target.closest("button,input,select")) {
      event.preventDefault();
      reset();
    }
  });

  canvas.addEventListener("pointerdown", event => {
    if (settings.sample.value) return;
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    start = event.clientX;
    speed = 0;
    last = performance.now();
    view.refresh();
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerId !== pointer) return;
    const distance = event.clientX - start;
    speed = Math.abs(distance) < 3 ? 0 : distance * Math.abs(distance) * 3.6;
  });
  canvas.addEventListener("pointerup", event => {
    if (event.pointerId === pointer) {
      pointer = undefined;
      revealUntil = performance.now() + 3500;
      view.refresh();
    }
  });
  canvas.addEventListener("pointercancel", stop);
  window.addEventListener("blur", stop);

  this.advance = timestamp => {
    const delta = Math.max(0, Math.min(50, timestamp - last));
    last = timestamp;
    if (speed) {
      // Keep fast, sustained scrubbing inside the supported calendar.
      const realTime = Date.now();
      const next = realTime + Math.round(timeData.offset + speed * delta);
      timeData.offset = Math.max(Date.UTC(1000, 0), Math.min(Date.UTC(9999, 0), next)) - realTime;
      revealUntil = timestamp + 3500;
      if (pointer === undefined) {
        speed *= Math.exp(-delta / 215);
        if (Math.abs(speed) < .4) speed = 0;
      }
    }
    return pointer !== undefined || speed !== 0;
  };

  this.readout = (clock, series, active, scene) => {
    const show = active || performance.now() < revealUntil;
    travel.hidden = scene?.example || state.mode === globals.MODE_SETTINGS || (!show && !clock.offset);
    if (travel.hidden) return;
    now.hidden = !clock.offset;
    when.hidden = !show;
    info.hidden = !show || !series;
    if (!show) return;
    if (!dateFormat || zone !== clock.zone) {
      zone = clock.zone;
      dateFormat = new Intl.DateTimeFormat("en-NZ", {timeZone: zone, dateStyle: "medium", timeStyle: "short"});
      timeFormat = new Intl.DateTimeFormat("en-NZ", {timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit"});
    }
    const minutes = Math.floor(Math.abs(clock.offset) / 60000);
    const offset = [Math.floor(minutes / 1440) + "d", Math.floor(minutes / 60) % 24 + "h", minutes % 60 + "m"]
      .filter(s => !s.startsWith("0")).join(" ") || "<1m";
    when.textContent = dateFormat.format(clock.currentDate) + (clock.offset ?
      "  ·  " + (clock.offset < 0 ? "−" : "+") + offset : "");
    const conditions = [];
    const row = scene?.hours[Math.floor(scene.t / 60)];
    if (scene && !row && settings.forecast.value) conditions.push("No hourly weather data");
    if (row && settings.wind.value && row.speed != null && row.from != null)
      conditions.push("Wind from " + row.from + "° · " + row.speed + " kn");
    if (row && settings.weather.value && row.rain != null)
      conditions.push("Rain " + row.rain + " mm/h");
    const event = {aurora: "Aurora forecast", meteors: "Meteor shower season", eclipse: "Solar eclipse", blood: "Total lunar eclipse"}[scene?.kind];
    if (event) conditions.push(event);
    if (scene?.layers.rainbows?.some(t => Math.abs(scene.t-t)<15)) conditions.push("Possible rainbow");
    weather.textContent = conditions.join(" · ");
    if (!series) return;
    const t = +clock.currentDate;
    const label = series.estimated(t) ? "Estimated tide" : "Tide forecast";
    const lines = [label + " " + series.height(t).toFixed(2) + " m"];
    const seen = new Set();
    for (let i = series.next(t); seen.size < 2; i++) {
      const event = series.event(i);
      if (seen.has(event.type)) continue;
      seen.add(event.type);
      lines.push((event.estimated ? "≈ " : "") + (event.type === "high" ? "High " : "Low ") + timeFormat.format(event.time));
    }
    info.textContent = lines[0] + "\n" + lines.slice(1).join("  \u00b7  ");
  };
}
