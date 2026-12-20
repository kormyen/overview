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
  let jump, playback, dismissed = false;
  let drag, turn = 0, speed = 0, swipeDelta = 0, last = 0, revealUntil = 0, fade;
  const clockTime = document.getElementById("clockTime");
  const clockDate = document.getElementById("clockDate");
  const windSpeed = document.getElementById("windSpeed");
  const windGust = document.getElementById("windGust");
  const windFrom = document.getElementById("windFrom");
  const temperature = document.getElementById("temperature");
  const tempHigh = document.getElementById("tempHigh");
  const tempLow = document.getElementById("tempLow");
  const seaLevel = document.getElementById("seaLevel");
  const uvHigh = document.getElementById("uvHigh");
  const uvIndex = document.getElementById("uvIndex");
  const waveHeight = document.getElementById("waveHeight");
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
    fade = setTimeout(() => {
      toggle.classList.add("idle");
    }, 3200);
  }
  window.addEventListener("pointermove", reveal);
  window.addEventListener("pointerdown", reveal);
  reveal();

  function stop() {
    drag = undefined;
    turn = speed = 0;
    jump = null;
    now.classList.remove("returning");
    pause();
  }

  function pause() {
    playback = null;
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
    dismissed = false;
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
    dismissed = paused;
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

  if (view.debug) {
    view.debug.toggle.onclick = () => {
      stop();
      view.debug.setOpen(!view.debug.open);
    };
  }

  function toggleSettings() {
    if (view.debug?.active) view.debug.setOpen(false);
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
    settings.sample.value = "";
    if (!timeData.offset || reduced.matches) {
      stop();
      timeData.offset = 0;
      revealUntil = 0;
      view.refresh();
      return;
    }
    // Target the live offset so time spent returning never leaves the clock behind.
    const distance = Math.abs(timeData.offset);
    const duration = Math.min(3000, Math.max(eventDuration(distance), 1000 * Math.min(1, distance / DAY_MS)));
    travelTo(0, duration);
    now.classList.add("returning");
    revealUntil = 0;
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
  canvas.addEventListener("dblclick", () => { if (!view.debug?.active) reset(); });
  window.addEventListener("keydown", event => {
    if (event.repeat || timeline.open) return;
    if (view.debug?.active) {
      if (event.key === "Escape") view.debug.setOpen(false);
      if (event.key === "ArrowLeft") view.debug.step(-1);
      if (event.key === "ArrowRight") view.debug.step(1);
      return;
    }
    if (event.key === "Escape") toggleSettings();
    if (event.code === "Space" && state.mode !== globals.MODE_SETTINGS &&
        !event.target.closest("button,input,select")) {
      event.preventDefault();
      reset();
    }
  });

  function dialPoint(event) {
    const {x, y, deadZone} = view.dial;
    const dx = event.clientX - x, dy = event.clientY - y;
    return Math.hypot(dx, dy) < deadZone ? null : {x: dx, y: dy};
  }

  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    const debug = !!view.debug?.active;
    if (!view.dial || (!debug && settings.sample.value)) return;
    if (!playback) stop();
    canvas.setPointerCapture(event.pointerId);
    // Lock the gesture at touch-down so a full turn can cross the swipe area.
    const swipe = event.clientY > view.dial.swipeTop;
    swipeDelta = 0;
    drag = {debug, swipe, startX: event.clientX, touchX: event.clientX, touchY: event.clientY, wasVisible: !travel.hidden,
      id: event.pointerId, point: dialPoint(event), moved: false, angle: 0};
    last = performance.now();
    view.refresh();
  });

  function move(event) {
    if (drag.swipe) {
      drag.touchX = event.clientX;
      drag.touchY = event.clientY;
      const distance = drag.touchX - drag.startX;
      speed = Math.abs(distance) < 3 ? 0 : distance * Math.abs(distance) * 3.6;
      if (speed) {
        if (playback) pause();
        if (!drag.debug) dismissed = false;
        drag.moved = true;
      }
      return;
    }
    const prev = drag.point, next = dialPoint(event);
    // Re-anchor after crossing the centre, where the angle is undefined.
    if (prev && next) {
      if (!drag.moved && Math.hypot(next.x - prev.x, next.y - prev.y) < 3) return;
      if (playback) pause();
      if (!drag.debug) dismissed = false;
      drag.moved = true;
      const cross = prev.x * next.y - prev.y * next.x;
      const dot = prev.x * next.x + prev.y * next.y;
      // Ignore a straight swipe that skipped over the centre between samples.
      if (dot >= 0 || Math.abs(cross) > view.dial.deadZone * Math.hypot(next.x - prev.x, next.y - prev.y)) {
        const delta = Math.atan2(cross, dot) / (2 * Math.PI);
        drag.angle += delta * 2 * Math.PI;
        if (drag.debug) view.debug.rotate(delta);
        else turn += delta;
      } else drag.angle = 0;
    } else drag.angle = 0;
    drag.point = next;
  }

  canvas.addEventListener("pointermove", event => {
    if (event.pointerId !== drag?.id) return;
    for (const sample of event.getCoalescedEvents?.() || []) move(sample);
    move(event);
  });
  function release(event) {
    if (event.pointerId !== drag?.id) return;
    if (event.type === "pointerup") {
      move(event);
      if (!drag.debug) dismissed = !drag.moved && drag.wasVisible;
    }
    const debug = drag.debug;
    if (event.type !== "pointerup" || reduced.matches || debug) speed = 0;
    drag = undefined;
    if (!debug) revealUntil = performance.now() + 3500;
    view.refresh();
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", release);
  window.addEventListener("blur", stop);

  this.advance = timestamp => {
    const previous = timeData.offset;
    const elapsedFrame = timestamp - last;
    last = timestamp;
    timeData.spinBlur = 0;
    if (jump) {
      const f = Math.min(1, Math.max(0, (timestamp - jump.startTime) / jump.duration));
      timeData.offset = clampOffset(jumpOffset(jump, f));
      if (!reduced.matches && f < 1) timeData.spinBlur = jumpBlur(jump, f);
      if (f === 1) {
        if (jump.destination != null) timeData.offset = clampOffset(jump.destination - Date.now());
        jump = null;
        now.classList.remove("returning");
      }
    } else if (playback) {
      const elapsed = Math.max(0, timestamp - playback.startTime);
      const next = Math.round(playback.from + elapsed * (DAY_MS / 12000 - 1));
      timeData.offset = clampOffset(next);
      if (next !== timeData.offset) stop();
    } else if (speed) {
      const dt = Math.max(0, Math.min(50, elapsedFrame));
      const delta = speed * dt;
      if (drag?.debug) view.debug.rotate(delta / DAY_MS);
      else timeData.offset = clampOffset(timeData.offset + delta);
      swipeDelta += drag?.debug ? delta : timeData.offset - previous;
      if (!reduced.matches) timeData.spinBlur = swipeBlur(speed, swipeDelta);
      if (!drag) {
        speed *= Math.exp(-dt / 215);
        if (Math.abs(speed) < .4) speed = 0;
      }
    } else if (turn) {
      timeData.offset = clampOffset(timeData.offset + turn * DAY_MS);
      turn = 0;
    }
    const rate = elapsedFrame > 0 ? (timeData.offset - previous) / elapsedFrame : 0;
    const fast = !!(jump || playback || drag || speed) && Math.abs(rate) > 12000;
    travel.classList[fast && !drag ? "add" : "remove"]("fast");
    // Keep the cloud optimisation independent of the visible trail.
    timeData.fastTravel = fast && !reduced.matches;
    timeData.trail = !timeData.fastTravel || speed ? 0 :
      Math.sign(rate) * Math.min(1, Math.log(Math.abs(rate) / 12000) / 4);
    return !!jump || !!playback || !!drag || !!speed;
  };

  this.drawGuide = c => {
    if (!drag || (!drag.swipe && !drag.point)) return;
    c.save();
    c.lineCap = "round";
    c.strokeStyle = "#e3faff";
    c.shadowColor = "#063655";
    c.shadowBlur = 3;
    function line(x1, y1, x2, y2, opacity) {
      c.globalAlpha = opacity;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }
    if (drag.swipe) {
      drawSwipeGuide(c, line);
      c.restore();
      return;
    }
    const {x, y, deadZone} = view.dial;
    const r = Math.hypot(drag.point.x, drag.point.y);
    const angle = Math.atan2(drag.point.y, drag.point.x);
    const sweep = drag.angle;
    const fade = Math.max(0, 1 - Math.abs(sweep) / Math.PI);
    const arcRadius = Math.min(r * .54, deadZone * 1.75);
    const gap = Math.min(24, r * .36);
    c.translate(x, y);
    c.rotate(angle);
    if (fade && Math.abs(sweep) > .01) {
      c.lineWidth = 1;
      c.setLineDash([3, 4]);
      line(0, 0, r * Math.cos(sweep), -r * Math.sin(sweep), .45 * fade);
      c.setLineDash([]);
      c.globalAlpha = .8 * fade;
      c.beginPath();
      c.arc(0, 0, arcRadius, -sweep, 0, sweep < 0);
      c.stroke();
    }
    c.lineWidth = 1.2;
    line(0, 0, r - gap, 0, .76);
    line(-3, 0, 3, 0, .95);
    line(0, -3, 0, 3, .95);
    c.globalAlpha = .85;
    c.beginPath();
    c.arc(r, 0, gap, 0, 2 * Math.PI);
    c.stroke();
    c.restore();
  };

  function drawSwipeGuide(c, line) {
    const {startX, touchX, touchY} = drag;
    const width = view.dial.x * 2, height = view.dial.height;
    // Use the playback row so the speed scale stays clear of the readouts.
    const y = height - Math.min(68, Math.max(26, height * .08));
    const direction = Math.sign(speed);
    const distance = Math.abs(touchX - startX);
    const intensity = Math.abs(speed) / (Math.abs(speed) + 36000);
    const radius = 24;
    c.lineWidth = 1.2;
    c.lineJoin = "round";
    c.globalAlpha = .85;
    c.beginPath();
    c.arc(touchX, touchY, radius, 0, Math.PI * 2);
    c.stroke();
    if (Math.abs(touchY - y) > radius + 6) {
      c.setLineDash([3, 4]);
      line(touchX, touchY + Math.sign(y - touchY) * radius, touchX, y, .42);
      c.setLineDash([]);
    }

    c.translate(startX, y);
    line(-4, 0, 4, 0, .95);
    line(0, -5, 0, 5, .95);
    for (const side of [-1, 1]) {
      const limit = (side < 0 ? startX : width - startX) - 10;
      const active = direction === side;
      const hint = direction === 0 || active;
      const count = direction ? 1 + Math.round(3 * intensity) : 2;
      const ahead = active ? distance + 58 : 50;
      const tip = active && ahead > limit ? distance - radius - 9 : Math.min(limit, ahead);
      const arrowStart = tip - (count - 1) * 8 - 8;
      // More marks light up with distance. Their height follows the same
      // quadratic increase as horizontal time travel.
      for (let x = 10; x < limit; x += 9) {
        if (hint && x >= arrowStart && x < tip + 4) continue;
        const lit = active && x <= distance;
        const h = 1.5 + 8 * x * x / (x * x + 12000);
        const alpha = lit ? .5 + .4 * intensity : (hint ? .3 : .12) * Math.max(0, 1 - x / 230);
        line(side * x, -h, side * x, h, alpha);
      }
      if (!hint) continue;
      if (active) {
        if (tip >= 14 && tip < distance) {
          if (arrowStart > 0) line(0, 0, side * arrowStart, 0, .55);
          line(side * (tip + 4), 0, side * distance, 0, .55);
        } else line(0, 0, side * distance, 0, .55);
      }
      for (let i = 0; i < count; i++) {
        const x = tip - i * 8;
        if (x < 14) break;
        c.globalAlpha = .92 - i * .18;
        c.beginPath();
        c.moveTo(side * (x - 5), -5);
        c.lineTo(side * x, 0);
        c.lineTo(side * (x - 5), 5);
        c.stroke();
      }
    }
    if (direction) {
      const dx = touchX - startX;
      c.lineWidth = 2;
      line(dx, -8 - intensity * 5, dx, 8 + intensity * 5, 1);
    }
  }

  this.readout = (clock, series, active, scene) => {
    if (timeline.open) updateTimeline();
    document.body.classList.toggle("dragging", !!(drag?.swipe || drag?.moved));
    const show = timeline.open || (!dismissed && (active || performance.now() < revealUntil || !!clock.offset));
    const cleanPlayback = !!playback && dismissed;
    toggle.hidden = cleanPlayback;
    if (view.debug && cleanPlayback) view.debug.toggle.hidden = true;
    travel.hidden = scene?.example || state.mode === globals.MODE_SETTINGS || !show;
    now.hidden = !clock.offset && !playback && !jump;
    if (travel.hidden) return;
    info.hidden = !series;
    const wall = wallTime(clock.currentDate, clock.zone);
    const time = hm(wall);
    if (clockTime.dateTime !== time) clockTime.dateTime = time;
    setText(clockTime, time.replace(":", ""));
    const date = [wall.getUTCFullYear(), pad(wall.getUTCMonth()+1), pad(wall.getUTCDate())].join("-");
    setText(clockDate, date);
    document.getElementById("simulated").hidden = !scene?.simulated;
    const row = scene?.hours[Math.floor(scene.t / 60)];
    const wind = settings.wind.value, uv = settings.uv.value, rain = settings.weather.value, waves = settings.waves.value;
    weather.hidden = !scene || !settings.forecast.value;
    windSpeed.parentElement.parentElement.hidden = !wind;
    uvIndex.parentElement.parentElement.hidden = !uv;
    rainRate.parentElement.parentElement.hidden = !rain;
    waveHeight.parentElement.parentElement.hidden = !waves;
    const height = scene?.waves ? selectedMarineAt(scene, +clock.currentDate, "height") : null;
    setText(waveHeight, height == null ? "—" : height.toFixed(1));
    const level = waves && settings.tide.value && scene ? tideReading(scene, series, +clock.currentDate) : "";
    setText(seaLevel, level);
    const datum = series ? "Tide height (m)" : "Sea level relative to mean sea level (m)";
    if (seaLevel.title !== datum) seaLevel.title = datum;
    setText(windSpeed, row?.speed == null ? "—" : row.speed.toFixed(1));
    setText(windFrom, row?.from == null || !row.speed ? "" : directions[Math.round(row.from / 22.5) % 16]);
    setText(windGust, row?.gust == null ? "" : String(Math.round(row.gust)));
    const range = settings.temperatureRange.value && scene?.daily;
    setText(temperature, scene?.temperature == null ? "—" : String(Math.round(scene.temperature)));
    setText(tempHigh, range?.high ? String(Math.round(range.high.temperature)) : "");
    setText(tempLow, range?.low ? String(Math.round(range.low.temperature)) : "");
    setText(uvHigh, scene?.daily?.uv == null ? "" : String(Math.round(scene.daily.uv)));
    setText(uvIndex, scene?.uv == null ? "—" : String(Math.round(scene.uv)));
    setText(rainRate, row?.rain == null ? "—" : row.rain.toFixed(1));
    const event = {rainbow: "Possible rainbow", aurora: "Aurora forecast", meteors: "Meteor shower season", eclipse: "Solar eclipse", blood: scene?.shadow?.edge < 1 ? "Partial lunar eclipse" : "Total lunar eclipse"}[scene?.kind];
    setText(skyInfo, event || (!weather.hidden && !row && (!waves || height == null) ? "No hourly weather data" : ""));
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

// The selected reading must never include tomorrow's values from the blended dial.
function selectedMarineAt(scene, time, field, minutes = 0) {
  return scene.marineRows?.length
    ? marineAt(scene.marineRows, time + minutes * 60000, field)
    : scene.waves && waveHeightAt(scene.waves, (scene.t + minutes) / 60, field);
}

function tideReading(scene, series, time) {
  const at = minutes => series ? series.height(time + minutes * 60000)
    : selectedMarineAt(scene, time, "seaLevel", minutes);
  const level = at(0);
  if (!Number.isFinite(level)) return "";
  const change = (at(5) ?? level) - (at(-5) ?? level);
  const arrow = change > .001 ? "↑" : change < -.001 ? "↓" : "";
  return (series?.estimated(time) ? "≈" : "") + (Math.abs(level) < .05 ? "0.0" : level.toFixed(1)) + arrow;
}

function eventDuration(delta) {
  const days = Math.abs(delta) / DAY_MS;
  return 1000 * Math.max(0.5, Math.min(1, days / 7), days / 365.25);
}

// Keep the first day of a swipe sharp, including when it crosses midnight.
// After that, ease in between one and three days per second.
function swipeBlur(rate, delta) {
  const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const daysPerSecond = Math.abs(rate) * 1000 / DAY_MS;
  return Math.sign(rate) * .55 * ease((daysPerSecond - 1) / 2) * ease((Math.abs(delta) / DAY_MS - 1) * 2);
}

function speedBlur(rate) {
  return rate / (Math.abs(rate) + 38000);
}

// Use the slope of the same easing curve as the clock. This also works
// when a single frame crosses several days or the eclipse approach point.
function jumpBlur(jump, fraction) {
  const {from, target, duration, f} = jumpSegment(jump, fraction);
  const slope = 4 * f * (1 - f);
  const rate = (target - from) * 1.5 * slope / duration;
  // Build quickly on short trips. Ease out even when the peak speed is
  // many years per second, so the last frame never snaps into focus.
  return speedBlur(rate) * Math.sqrt(slope);
}

function jumpOffset(jump, fraction) {
  const {from, target, f} = jumpSegment(jump, fraction);
  return from + (target - from) * f * f * (3 - 2 * f);
}

// Reserve the last part of long jumps for the shadow crossing the disc.
function jumpSegment({from, target, approach, duration}, f) {
  if (approach != null) {
    if (f < 0.4) {
      target = approach;
      duration *= .4;
      f /= 0.4;
    } else {
      from = approach;
      duration *= .6;
      f = (f - 0.4) / 0.6;
    }
  }
  return {from, target, duration, f};
}
