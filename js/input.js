"use strict";

function Input(view) {
  const {canvas, timeData} = view;
  const toggle = document.getElementById("settingsToggle");
  const travel = document.getElementById("travel");
  const weather = document.getElementById("weatherInfo");
  const info = document.getElementById("tideInfo");
  const now = document.getElementById("now");
  const play = document.getElementById("playTime");
  const timeline = document.getElementById("timeline");
  const timelineToggle = document.getElementById("timelineToggle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let jump, playback;
  let pointer, start, speed = 0, last = 0, revealUntil = 0, fade;
  const clockTime = document.getElementById("clockTime");
  const clockDate = document.getElementById("clockDate");
  const windSpeed = document.getElementById("windSpeed");
  const windFrom = document.getElementById("windFrom");
  const rainRate = document.getElementById("rainRate");
  const skyInfo = document.getElementById("skyInfo");
  const conditions = document.getElementById("conditions");
  const directions = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
  const pad = n => String(n).padStart(2, "0");
  const hm = wall => pad(wall.getUTCHours()) + ":" + pad(wall.getUTCMinutes());
  const setText = (element, value) => {
    if (element.textContent !== value) element.textContent = value;
  };

  function reveal() {
    toggle.classList.remove("idle");
    clearTimeout(fade);
    timelineToggle.classList.remove("idle");
    fade = setTimeout(() => {
      toggle.classList.add("idle");
      timelineToggle.classList.add("idle");
    }, 3200);
  }
  window.addEventListener("pointermove", reveal);
  window.addEventListener("pointerdown", reveal);
  reveal();

  function stop() {
    pointer = undefined;
    speed = 0;
    jump = playback = null;
    play.classList.remove("playing");
    play.setAttribute("aria-label", "Play");
    play.title = "Play";
  }

  function clampOffset(offset) {
    const realTime = Date.now();
    return Math.max(Date.UTC(1000, 0) - realTime, Math.min(Date.UTC(9999, 0) - realTime, Math.round(offset)));
  }

  function step(direction) {
    // Repeated taps move the destination by whole days, even mid-transition.
    const target = clampOffset((jump?.target ?? timeData.offset) + direction * DAY_MS);
    travelTo(target, 1000);
  }

  function travelTo(target, duration, destination, contact) {
    stop();
    const startTime = performance.now();
    if (reduced.matches) timeData.offset = target;
    else {
      jump = {startTime, from: timeData.offset, target, duration, destination};
      const approach = contact - Date.now();
      if (approach > timeData.offset && approach < target) jump.approach = approach;
    }
    revealUntil = startTime + 4500;
    view.refresh();
  }

  let list;
  function updateTimeline() {
    const {lat, lon} = view.location;
    const {forecast} = view;
    const key = [lat, lon, timeData.zone].join("/");
    if (list?.key !== key) {
      const start = +timeData.currentDate;
      list = {key, start, events: skyTimeline(start, lat, lon)};
    }
    if (list.rendered && list.weather === forecast.weather.data && list.aurora === forecast.aurora.data) return;
    list.rendered = true;
    list.weather = forecast.weather.data;
    list.aurora = forecast.aurora.data;
    const zone = timeData.zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    setText(document.getElementById("timelineLocation"),
      lat.toFixed(2) + "°, " + lon.toFixed(2) + "° · " + zone);
    const rows = document.getElementById("timelineRows");
    const events = list.events.concat(forecastTimeline(forecast, list.start, lat, lon, Date.now()));
    const focused = document.activeElement?.dataset?.time;
    rows.replaceChildren();
    if (!events.length) rows.textContent = "No events found for this location.";
    for (const {time, label, detail, contact} of events.sort((a, b) => a.time - b.time)) {
      const button = document.createElement("button");
      button.dataset.time = time;
      const name = document.createElement("span");
      name.textContent = label;
      const subtitle = document.createElement("small");
      subtitle.textContent = detail;
      name.append(subtitle);
      const date = document.createElement("time");
      const wall = wallTime(new Date(time), zone);
      date.dateTime = new Date(time).toISOString();
      date.textContent = wall.toISOString().slice(0, 10).replaceAll("-", " ");
      const hour = document.createElement("small");
      hour.textContent = hm(wall);
      date.append(hour);
      button.append(name, date);
      button.onclick = () => {
        timeline.close();
        const target = clampOffset(time - Date.now());
        travelTo(target, eventDuration(target - timeData.offset), time, contact);
      };
      rows.append(button);
      if (focused === button.dataset.time) button.focus({preventScroll: true});
    }
  }
  timelineToggle.onclick = () => {
    stop();
    list = null;
    updateTimeline();
    timeline.showModal();
    document.getElementById("timelineRows").scrollTop = 0;
  };
  document.getElementById("closeTimeline").onclick = () => timeline.close();

  document.getElementById("previousDay").onclick = () => step(-1);
  document.getElementById("nextDay").onclick = () => step(1);
  play.onclick = () => {
    const paused = !playback;
    stop();
    if (paused) {
      playback = {startTime: performance.now(), from: timeData.offset};
      play.classList.add("playing");
      play.setAttribute("aria-label", "Pause");
      play.title = "Pause";
    }
    revealUntil = performance.now() + 3500;
    view.refresh();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });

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
    if (event.repeat || timeline.open) return;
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
    stop();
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
    const previous = timeData.offset;
    const elapsedFrame = timestamp - last;
    const delta = Math.max(0, Math.min(50, timestamp - last));
    last = timestamp;
    if (jump) {
      const f = Math.min(1, Math.max(0, (timestamp - jump.startTime) / jump.duration));
      timeData.offset = clampOffset(jumpOffset(jump, f));
      if (f === 1) {
        if (jump.destination != null) timeData.offset = clampOffset(jump.destination - Date.now());
        jump = null;
      }
    } else if (playback) {
      const elapsed = Math.max(0, timestamp - playback.startTime);
      const next = Math.round(playback.from + elapsed * (DAY_MS / 12000 - 1));
      timeData.offset = clampOffset(next);
      if (next !== timeData.offset) stop();
    } else if (speed) {
      // Keep fast, sustained scrubbing inside the supported calendar.
      timeData.offset = clampOffset(timeData.offset + speed * delta);
      revealUntil = timestamp + 3500;
      if (pointer === undefined) {
        speed *= Math.exp(-delta / 215);
        if (Math.abs(speed) < .4) speed = 0;
      }
    }
    const rate = elapsedFrame > 0 ? (timeData.offset - previous) / elapsedFrame : 0;
    const fast = !!(jump || playback || speed) && Math.abs(rate) > 12000;
    travel.classList[fast ? "add" : "remove"]("fast");
    timeData.trail = !fast || reduced.matches ? 0 :
      Math.sign(rate) * Math.min(1, Math.log(Math.abs(rate) / 12000) / 4);
    return !!jump || !!playback || pointer !== undefined || speed !== 0;
  };

  this.readout = (clock, series, active, scene) => {
    timelineToggle.hidden = !!scene?.example || state.mode === globals.MODE_SETTINGS;
    if (timeline.open) updateTimeline();
    const show = active || performance.now() < revealUntil || !!clock.offset;
    travel.hidden = scene?.example || state.mode === globals.MODE_SETTINGS || !show;
    if (travel.hidden) return;
    now.hidden = !clock.offset && !playback && !jump;
    info.hidden = !series;
    const wall = wallTime(clock.currentDate, clock.zone);
    setText(clockTime, hm(wall).replace(":", " "));
    const date = [wall.getUTCFullYear(), pad(wall.getUTCMonth()+1), pad(wall.getUTCDate())].join(" ");
    const minutes = Math.floor(Math.abs(clock.offset) / 60000);
    const offset = [Math.floor(minutes / 1440) + "d", Math.floor(minutes / 60) % 24 + "h", minutes % 60 + "m"]
      .filter(s => !s.startsWith("0")).join(" ") || "<1m";
    setText(clockDate, date + (clock.offset ? "   ·   " + (clock.offset < 0 ? "−" : "+") + offset : ""));
    const row = scene?.hours[Math.floor(scene.t / 60)];
    const wind = settings.wind.value, rain = settings.weather.value;
    weather.hidden = !scene || !settings.forecast.value || !(wind || rain);
    windSpeed.parentElement.hidden = windFrom.parentElement.hidden = !wind;
    rainRate.parentElement.hidden = !rain;
    setText(windSpeed, row?.speed == null ? "—" : row.speed.toFixed(1) + " kn");
    setText(windFrom, row?.from == null || row.speed === 0 ? "—" :
      Math.round(row.from) + "° " + directions[Math.round(row.from / 22.5) % 16]);
    setText(rainRate, row?.rain == null ? "—" : row.rain.toFixed(1) + " mm/h");
    const event = {aurora: "Aurora forecast", meteors: "Meteor shower season", eclipse: "Solar eclipse", blood: scene?.shadow?.edge < 1 ? "Partial lunar eclipse" : "Total lunar eclipse"}[scene?.kind];
    setText(skyInfo, event || (!weather.hidden && !row ? "No hourly weather data" : ""));
    conditions.hidden = weather.hidden && !skyInfo.textContent && !series;
    if (!series) return;
    const t = +clock.currentDate;
    const label = series.estimated(t) ? "Estimated tide" : "Tide forecast";
    const lines = [label + " " + series.height(t).toFixed(2) + " m"];
    const seen = new Set();
    for (let i = series.next(t); seen.size < 2; i++) {
      const event = series.event(i);
      if (seen.has(event.type)) continue;
      seen.add(event.type);
      const tideWall = wallTime(new Date(event.time), clock.zone);
      lines.push((event.estimated ? "≈ " : "") + (event.type === "high" ? "High " : "Low ") + ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][tideWall.getUTCDay()] + " " + hm(tideWall));
    }
    setText(info, lines[0] + "\n" + lines.slice(1).join("  \u00b7  "));
  };
}

function eventDuration(delta) {
  const days = Math.abs(delta) / DAY_MS;
  return 1000 * Math.max(0.5, Math.min(1, days / 7), days / 365.25);
}

// Reserve the last part of long jumps for the shadow crossing the disc.
function jumpOffset({from, target, approach}, f) {
  if (approach != null) {
    if (f < 0.4) {
      target = approach;
      f /= 0.4;
    } else {
      from = approach;
      f = (f - 0.4) / 0.6;
    }
  }
  return from + (target - from) * f * f * (3 - 2 * f);
}
