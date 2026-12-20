"use strict";

function Input(view) {
  const {canvas, timeData} = view;
  const toggle = document.getElementById("settingsToggle");
  const travel = document.getElementById("travel");
  const ruler = document.getElementById("timeRuler");
  let rulerBox;
  function measureRuler() {
    rulerBox = ruler.getBoundingClientRect();
  }
  const weather = document.getElementById("weatherInfo");
  const info = document.getElementById("tideInfo");
  const now = document.getElementById("now");
  const simulated = document.getElementById("simulated");
  const timeline = document.getElementById("timeline");
  const timelineToggle = document.getElementById("timelineToggle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let jump, dismissed = false;
  let controlsOpacity = 1, controlsFade;
  let releasedGuide, hover;
  const hoverStrength = .32;
  const hoverDuration = 250;
  function hoverAmount(now) {
    if (!hover) return 0;
    if (!hover.swipe) return hover.amount;
    const target = hover.leaving ? 0 : 1;
    return reduced.matches ? target : hover.from + (target - hover.from) * guideEase(now - hover.started, hoverDuration);
  }
  function leaveHover() {
    if (!hover || hover.leaving) return;
    const now = performance.now();
    hover = hover.swipe ? {...hover, from: hoverAmount(now), started: now, leaving: true} : undefined;
    view.refresh();
  }
  function inSliderArea(event) {
    const cx = rulerCenter();
    return cx < view.dial.x ? event.clientX <= 2 * cx : event.clientY > view.dial.swipeTop;
  }
  function updateHover(event) {
    if (event.pointerType !== "mouse" || event.buttons || !view.dial || jump || speed ||
        settings.dialog?.open || timeline.open || view.debug?.open) return leaveHover();
    const swipe = inSliderArea(event);
    if (swipe) {
      if (!rulerBox) return leaveHover();
      if (!hover?.swipe || hover.leaving) {
        const now = performance.now();
        hover = {swipe, started: now, from: hover?.swipe ? hoverAmount(now) : 0};
      }
      hover.touchX = event.clientX;
    } else {
      const point = dialPoint(event);
      if (!point) return leaveHover();
      const {x, radius, deadZone, swipeTop} = view.dial;
      const r = Math.hypot(point.x, point.y);
      const cx = rulerCenter();
      // Fade before the slider boundary too, where it cuts into the circle.
      const clearance = cx < x ? event.clientX - 2 * cx : swipeTop - event.clientY;
      const amount = guideEase(Math.min(radius - r, clearance), radius * .34) *
        guideEase(r - deadZone, radius * .18);
      if (!amount) return leaveHover();
      hover = {swipe, point, amount, guideFade: 1};
    }
    view.refresh();
  }
  const guideDuration = 500;
  function guideEase(value, range = guideDuration) {
    const f = Math.max(0, Math.min(1, value / range));
    return f * f * (3 - 2 * f);
  }
  function guideOpacity(guide, now) {
    if (reduced.matches) return 1;
    if (guide.released != null) return guide.opacity * guideEase(guideDuration - (now - guide.released));
    const from = guide.fromOpacity ?? 0;
    return from + (1 - from) * guideEase(now - guide.started);
  }

  function rulerOffset(guide, now) {
    if (guide.released != null)
      return guide.offset * guideEase(guideDuration - (now - guide.released));
    const carry = (guide.carry ?? 0) * (1 - guideEase(now - guide.started, 160));
    return guide.touchX - guide.startX + carry;
  }

  let drag, turn = 0, previewDelta = 0, speed = 0, swipeDelta = 0, last = 0;
  const clockTime = document.getElementById("clockTime");
  const clockDate = document.getElementById("clockDate");
  const rollTime = rollingReadout(clockTime, reduced);
  const rollDate = rollingReadout(clockDate, reduced);
  const windSpeed = document.getElementById("windSpeed");
  const windGust = document.getElementById("windGust");
  const windFrom = document.getElementById("windFrom");
  const temperature = document.getElementById("temperature");
  const tempHigh = document.getElementById("tempHigh");
  const tempLow = document.getElementById("tempLow");
  const seaUnit = document.getElementById("seaUnit");
  const seaLevel = document.getElementById("seaLevel");
  const uvHigh = document.getElementById("uvHigh");
  const uvLow = document.getElementById("uvLow");
  const uvIndex = document.getElementById("uvIndex");
  const seaTemperature = document.getElementById("seaTemperature");
  const waveHeight = document.getElementById("waveHeight");
  const visibility = document.getElementById("visibility");
  const rainRate = document.getElementById("rainRate");
  const visHigh = document.getElementById("visHigh");
  const visLow = document.getElementById("visLow");
  const rainHigh = document.getElementById("rainHigh");
  const rainLow = document.getElementById("rainLow");
  const skyInfo = document.getElementById("skyInfo");
  const conditions = document.getElementById("conditions");
  const readings = new Map([
    windSpeed, windGust, temperature, tempHigh, tempLow, seaLevel, waveHeight, seaTemperature, uvHigh, uvLow, uvIndex,
    rainRate, rainHigh, rainLow, visibility, visHigh, visLow
  ].map(element => [element, rollingReadout(element, reduced)]));
  const directions = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
  const pad = n => String(n).padStart(2, "0");
  const hm = wall => pad(wall.getUTCHours()) + ":" + pad(wall.getUTCMinutes());
  const setText = (element, value) => {
    if (element.textContent !== value) element.textContent = value;
  };

  function stop() {
    hover = undefined;
    releasedGuide = undefined;
    drag = undefined;
    turn = previewDelta = speed = 0;
    jump = null;
    now.classList.remove("returning");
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

  function stepMonth(direction) {
    const now = Date.now();
    const from = now + (jump?.target ?? timeData.offset);
    travelTo(clampOffset(shiftMonth(from, direction, timeData.zone) - now), 1000);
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
    const timestamp = Date.now();
    const weatherRows = timestamp < forecast.weather.expires ? forecast.weather.data : null;
    const aurora = timestamp < forecast.aurora.expires ? forecast.aurora.data : null;
    if (list.rendered && list.weather === weatherRows && list.aurora === aurora) return;
    list.rendered = true;
    list.weather = weatherRows;
    list.aurora = aurora;
    const zone = timeData.zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    setText(document.getElementById("timelineLocation"),
      lat.toFixed(2) + "°, " + lon.toFixed(2) + "° · " + zone);
    const rows = document.getElementById("timelineRows");
    const events = list.events.concat(forecastTimeline(forecast, list.start, lat, lon, timestamp));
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
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });

  if (view.debug) {
    view.debug.toggle.onclick = event => {
      event.stopPropagation();
      toggleSettings();
      view.debug.setOpen(true);
      document.getElementById("closeLabs").focus({preventScroll: true});
    };
  }

  function toggleSettings() {
    if (view.debug?.active) view.debug.setOpen(false);
    stop();
    window.dispatchEvent(new CustomEvent("settingsToggled"));
    const open = state.mode === globals.MODE_SETTINGS;
    toggle.setAttribute("aria-expanded", open);
    toggle.setAttribute("aria-label", open ? "Close settings" : "Settings");
    view.refresh();
  }

  function reset() {
    if (!timeData.offset || reduced.matches) {
      stop();
      timeData.offset = 0;
      view.refresh();
      return;
    }
    // Target the live offset so time spent returning never leaves the clock behind.
    const distance = Math.abs(timeData.offset);
    const duration = Math.min(3000, Math.max(eventDuration(distance), 1000 * Math.min(1, distance / DAY_MS)));
    travelTo(0, duration);
    now.classList.add("returning");
  }

  toggle.addEventListener("click", toggleSettings);
  document.getElementById("closeSettings").onclick = toggleSettings;
  document.getElementById("settingsDialog").addEventListener("cancel", event => {
    event.preventDefault();
    toggleSettings();
  });
  let pillDragged = false;
  simulated.onclick = event => {
    if (pillDragged && event.detail) return;
    toggleSettings();
    settings.showWeatherPage(true);
  };
  settings.container.addEventListener("click", () => {
    settings.showSettings();
    view.refresh();
  });
  // Checkbox changes are committed after the browser dispatches the click.
  settings.container.addEventListener("change", () => {
    settings.showSettings();
    view.refresh();
  });
  settings.container.addEventListener("input", () => {
    view.refresh();
  });
  now.addEventListener("click", reset);
  canvas.addEventListener("dblclick", () => { if (!view.debug?.active) reset(); });
  window.addEventListener("keydown", event => {
    if (event.repeat || timeline.open || settings.dialog?.open) return;
    if (view.debug?.active) {
      if (event.key === "Escape") view.debug.setOpen(false);
      if (event.key === "ArrowLeft") view.debug.step(-1);
      if (event.key === "ArrowRight") view.debug.step(1);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || drag) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      step(event.key === "ArrowRight" ? 1 : -1);
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      stepMonth(event.key === "ArrowUp" ? 1 : -1);
    }
    if (event.key === "Escape") toggleSettings();
    if (event.code === "Space" && state.mode !== globals.MODE_SETTINGS &&
        !event.target.closest("button,input,select")) {
      event.preventDefault();
      reset();
    }
  });

  // Trackpads already send momentum events. Accumulate each delta once per frame.
  function scrollTime(event) {
    if (drag || event.ctrlKey || event.metaKey || event.altKey || timeline.open ||
        settings.dialog?.open || view.debug?.open) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    if (jump || speed || releasedGuide) stop();
    // One minute per pixel, 15 minutes per line, or one day per page.
    const days = delta / (event.deltaMode === 2 ? 1 : event.deltaMode === 1 ? 96 : 1440);
    if (view.debug?.active) {
      view.debug.rotate(days);
      previewDelta += days * DAY_MS;
    } else turn += days;
    view.refresh();
  }
  for (const target of [canvas, travel])
    target.addEventListener("wheel", scrollTime, {passive: false});

  function dialPoint(event) {
    const {x, y, deadZone} = view.dial;
    const dx = event.clientX - x, dy = event.clientY - y;
    return Math.hypot(dx, dy) < deadZone ? null : {x: dx, y: dy};
  }

  function pointerDown(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const debug = !!view.debug?.active;
    if (!view.dial) return;
    const returning = releasedGuide;
    const hint = event.pointerType === "mouse" ? hover : null;
    stop();
    const pill = event.currentTarget === simulated;
    if (pill) pillDragged = false;
    (pill ? simulated : canvas).setPointerCapture(event.pointerId);
    // Lock the gesture at touch-down so a full turn can cross the swipe area.
    const onRuler = rulerBox && event.clientX >= rulerBox.left && event.clientX <= rulerBox.right &&
      event.clientY >= rulerBox.top && event.clientY <= rulerBox.bottom;
    const swipe = pill || onRuler || inSliderArea(event);
    if (hint && hint.swipe === swipe) hover = hint;
    // Keep the return animation running until the new gesture actually moves.
    if (swipe && returning?.swipe) releasedGuide = returning;
    swipeDelta = 0;
    drag = {debug, swipe, pill, startX: event.clientX, touchX: event.clientX, touchY: event.clientY,
      id: event.pointerId, point: dialPoint(event), moved: false, guideFade: 1};
    last = performance.now();
    view.refresh();
  }

  function beginDrag() {
    if (!drag.moved) {
      drag.started = performance.now();
      if (hover && !drag.swipe) drag.fromOpacity = hoverStrength * hoverAmount(drag.started);
      hover = undefined;
      if (drag.swipe && releasedGuide?.swipe) {
        drag.fromOpacity = guideOpacity(releasedGuide, drag.started);
        if (drag.fromOpacity > 0)
          drag.carry = rulerOffset(releasedGuide, drag.started) - (drag.touchX - drag.startX);
        releasedGuide = undefined;
      }
    }
    drag.moved = true;
    if (drag.pill) pillDragged = true;
  }

  function move(event) {
    if (drag.swipe) {
      drag.touchX = event.clientX;
      drag.touchY = event.clientY;
      const distance = drag.touchX - drag.startX;
      speed = swipeSpeed(distance, rulerCenter());
      if (speed) beginDrag();
      return;
    }
    const prev = drag.point, next = dialPoint(event);
    // Re-anchor after crossing the centre, where the angle is undefined.
    if (prev && next) {
      if (!drag.moved && Math.hypot(next.x - prev.x, next.y - prev.y) < 3) return;
      beginDrag();
      const cross = prev.x * next.y - prev.y * next.x;
      const dot = prev.x * next.x + prev.y * next.y;
      // Ignore a straight swipe that skipped over the centre between samples.
      if (dot >= 0 || Math.abs(cross) > view.dial.deadZone * Math.hypot(next.x - prev.x, next.y - prev.y)) {
        const delta = Math.atan2(cross, dot) / (2 * Math.PI);
        // Both directions count towards the half-turn fade.
        drag.guideFade = Math.max(0, drag.guideFade - 2 * Math.abs(delta));
        if (drag.debug) {
          view.debug.rotate(delta);
          previewDelta += delta * DAY_MS;
        } else turn += delta;
      }
    }
    drag.point = next;
  }

  canvas.addEventListener("pointerleave", leaveHover);
  window.addEventListener("resize", leaveHover);
  function pointerMove(event) {
    if (!drag) return updateHover(event);
    if (event.pointerId !== drag?.id) return;
    for (const sample of event.getCoalescedEvents?.() || []) move(sample);
    move(event);
  }
  function release(event) {
    if (event.pointerId !== drag?.id) return;
    if (event.type === "pointerup") {
      move(event);
      if (!drag.pill && !drag.debug && !drag.moved && !view.debug?.open && toggle.getAttribute("aria-expanded") !== "true") {
        leaveHover();
        dismissed = !dismissed;
        controlsFade = {start: performance.now(), from: controlsOpacity};
      }
    }
    // Keep the final geometry independent of any subsequent swipe inertia.
    const released = performance.now();
    const opacity = drag.moved && guideOpacity(drag, released);
    if (!reduced.matches && opacity)
      releasedGuide = {...drag, released, opacity, offset: drag.swipe ? rulerOffset(drag, released) : 0};
    const debug = drag.debug;
    if (event.type !== "pointerup" || reduced.matches || debug) speed = 0;
    drag = undefined;
    view.refresh();
  }
  for (const target of [canvas, simulated]) {
    target.addEventListener("pointerdown", pointerDown);
    target.addEventListener("pointermove", pointerMove);
    target.addEventListener("pointerup", release);
    target.addEventListener("pointercancel", release);
    target.addEventListener("lostpointercapture", release);
  }
  window.addEventListener("blur", stop);

  this.advance = timestamp => {
    // Read before the frame writes. Mobile viewport changes can settle over
    // multiple frames after rotation or browser toolbar changes.
    if (rulerBox) measureRuler();
    timeData.jumping = !!jump;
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
    } else if (speed) {
      const dt = Math.max(0, Math.min(50, elapsedFrame));
      const delta = speed * dt;
      if (drag?.debug) {
        view.debug.rotate(delta / DAY_MS);
        previewDelta += delta;
      } else timeData.offset = clampOffset(timeData.offset + delta);
      swipeDelta += drag?.debug ? delta : timeData.offset - previous;
      if (!reduced.matches) timeData.spinBlur = swipeBlur(speed, swipeDelta);
      if (!drag) {
        // Shed the extra edge speed quickly, then coast at the normal rate.
        const daysPerSecond = Math.abs(speed) * 1000 / DAY_MS;
        speed *= Math.exp(-dt / (215 / Math.max(1, daysPerSecond / 3)));
        if (Math.abs(speed) < .4) speed = 0;
      }
    } else if (turn) {
      timeData.offset = clampOffset(timeData.offset + turn * DAY_MS);
      turn = 0;
    }
    const rate = elapsedFrame > 0 ? (timeData.offset - previous + previewDelta) / elapsedFrame : 0;
    previewDelta = 0;
    timeData.travelRate = rate;
    const fast = !!(jump || drag || speed) && Math.abs(rate) > 12000;
    // Keep the cloud optimisation independent of the visible trail.
    timeData.fastTravel = fast && !reduced.matches;
    timeData.trail = !jump || !timeData.fastTravel ? 0 :
      Math.sign(rate) * Math.min(1, Math.log(Math.abs(rate) / 12000) / 4);
    if (controlsFade) {
      const f = reduced.matches ? 1 : Math.max(0, Math.min(1, (timestamp - controlsFade.start) / 300));
      controlsOpacity = controlsFade.from + ((dismissed ? 0 : 1) - controlsFade.from) * f * f * (3 - 2 * f);
      if (f === 1) controlsFade = null;
    }
    if (releasedGuide && timestamp - releasedGuide.released >= guideDuration) releasedGuide = undefined;
    const hovering = hover?.swipe && !reduced.matches && timestamp - hover.started < hoverDuration;
    if (!hovering && hover?.leaving) hover = undefined;
    return !!jump || !!drag || !!speed || !!releasedGuide || !!controlsFade || !!hovering;
  };

  this.drawGuide = (c, marker) => {
    const now = performance.now();
    const guide = drag?.moved ? drag : releasedGuide;
    // The compact ruler belongs to the controls, even during a radial fade.
    if (rulerBox && !guide?.swipe) {
      let visible = 1;
      if (guide && !reduced.matches) {
        const at = guide.released ?? now;
        visible = 1 - guideEase(at - guide.started, 200);
        if (guide.released != null) visible += (1 - visible) * guideEase(now - at, 200);
      } else if (guide) visible = 0;
      if (visible) drawRuler(c, null, 0, visible);
    }
    const radial = guide || (hover?.swipe ? null : hover);
    if (!radial || (!radial.swipe && (!radial.point || !radial.guideFade))) return;
    const opacity = guide ? guideOpacity(guide, now) : hoverStrength * hoverAmount(now);
    c.save();
    c.lineCap = "round";
    c.strokeStyle = "#e3faff";
    c.shadowColor = "#063655";
    c.shadowBlur = 3;
    function line(x1, y1, x2, y2, alpha) {
      c.globalAlpha = opacity * alpha;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }
    if (guide?.swipe) {
      drawRuler(c, guide, opacity);
      c.restore();
      return;
    }
    const {x, y, deadZone} = view.dial;
    const r = Math.hypot(radial.point.x, radial.point.y);
    const angle = Math.atan2(radial.point.y, radial.point.x);
    const fade = radial.guideFade;
    const arcRadius = deadZone;
    const gap = Math.min(24, r * .36);
    // Use the shortest angle so alignment also works across midnight.
    const delta = marker ? marker.angle - angle : 0;
    const offset = Math.atan2(Math.sin(delta), Math.cos(delta));
    const separation = Math.abs(offset) * 180 / Math.PI;
    const detail = guideEase(separation - 12, 6) * fade;
    c.translate(x, y);
    if (detail > 0) {
      c.lineWidth = 1;
      c.setLineDash([3, 4]);
      line(0, 0, marker.distance * Math.cos(marker.angle), marker.distance * Math.sin(marker.angle), .45 * detail);
      c.setLineDash([]);
    }
    c.rotate(angle);
    if (detail > 0) {
      c.globalAlpha = opacity * .8 * detail;
      c.beginPath();
      c.arc(0, 0, arcRadius, 0, offset, offset < 0);
      c.stroke();
    }
    c.lineWidth = 1.2;
    line(0, 0, r - gap, 0, .76 * fade);
    line(-3, 0, 3, 0, .95 * fade);
    line(0, -3, 0, 3, .95 * fade);
    c.globalAlpha = opacity * .85 * fade;
    c.beginPath();
    c.arc(r, 0, gap, 0, 2 * Math.PI);
    c.stroke();
    c.restore();
  };

  // The expanded ruler extends equally far on both sides of the time.
  function rulerCenter() {
    return view.dial.rulerCenter ?? view.dial.x;
  }

  // Move the gold marker by the finger displacement, even for off-centre starts.
  function drawRuler(c, guide, opacity, visible = 1) {
    const {x, height} = view.dial;
    const cx = rulerCenter();
    // The concealed landscape controls still occupy their normal layout slot.
    const box = rulerBox ?? (cx < x ? ruler.getBoundingClientRect() : null);
    const y = box ? box.top + box.height / 2 : height - 32;
    const half = box ? Math.max(4, box.width / 2 - 3) : Math.min(x * .5, 110);
    const count = Math.max(4, Math.round(half / 5.5));
    const step = half / count;
    // Feather only the extension. The marker still travels the full range.
    const extension = Math.max(0, cx - half);
    const extent = guide ? Math.floor((half + extension * .88) / step) : count;
    const distance = guide ? rulerOffset(guide, performance.now()) : 0;
    const offset = Math.max(2 - cx, Math.min(cx - 2, distance));
    const base = rulerBox ? controlsOpacity * visible : opacity;
    // The full swipe area accepts drags, but only the compact tick span lights up.
    const focus = !guide && hover?.swipe ? hover.touchX - cx : null;
    const hint = focus != null && Math.abs(focus) <= half ? hoverAmount(performance.now()) * base : 0;
    c.save();
    c.translate(cx, y);
    c.lineCap = "round";
    c.shadowBlur = 2;
    c.shadowColor = "#071e4240";
    function tick(at, h, alpha, colour, width) {
      c.strokeStyle = colour;
      c.globalAlpha = alpha;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(at, -h);
      c.lineTo(at, h);
      c.stroke();
    }
    for (let i = -extent; i <= extent; i++) {
      if (!i) continue;
      const at = step * i;
      const extended = Math.abs(i) > count;
      const fade = extended ? guideEase(half + extension * .88 - Math.abs(at), extension * .5) : 1;
      const alpha = extended ? opacity : base;
      const lit = hint ? hint * guideEase(32 - Math.abs(at - focus), 32) :
        at * offset > 0 ? opacity * Math.min(1, Math.max(0, Math.abs(offset) - Math.abs(at) + .5)) : 0;
      const major = i % 4 === 0;
      tick(at, (major ? 3.6 : 2) + 2.5 * lit, fade * (alpha * (major ? .65 : .36) + (major ? .3 : .56) * lit),
        "#fff", .9);
    }
    if (Math.abs(offset) > 2) tick(0, 4, .65 * opacity, "#fff", .9);
    if (guide) {
      const radius = 19;
      const dx = Math.min(guide.touchX - cx, cx < x ? cx - radius : cx);
      const dy = guide.touchY - y;
      c.strokeStyle = "#e3faff";
      c.lineWidth = 1.1;
      c.globalAlpha = opacity * .85;
      c.beginPath();
      c.arc(dx, dy, radius, 0, Math.PI * 2);
      c.stroke();
    }
    tick(offset, 8, base, "#ffcc73", 1.6);
    c.restore();
  }

  this.readout = (clock, series, scene) => {
    if (timeline.open) updateTimeline();
    document.body.classList.toggle("dragging", !!drag?.moved);
    document.body.classList.toggle("ruler-fading", !!releasedGuide?.swipe);
    const editing = state.mode === globals.MODE_SETTINGS;
    const showSettings = editing || scene?.example;
    const alpha = showSettings ? 1 : controlsOpacity;
    if (this.lastOpacity !== alpha) {
      this.lastOpacity = alpha;
      document.body.style.setProperty("--controls-opacity", alpha);
    }
    const inactive = dismissed && !showSettings;
    if (travel.inert !== inactive) toggle.inert = travel.inert = inactive;
    // Keep both readouts in layout so rotation can fit the dial while they are invisible.
    const concealed = showSettings || (dismissed && !controlsFade);
    travel.classList.toggle("concealed", concealed);
    now.disabled = !clock.offset && !jump;
    if (concealed) {
      rulerBox = null;
      return;
    }
    info.hidden = !series;
    const wall = wallTime(clock.currentDate, clock.zone);
    const time = hm(wall);
    if (clockTime.dateTime !== time) clockTime.dateTime = time;
    rollTime(time.replace(":", ""), clock.travelRate || 0, time);
    const date = [wall.getUTCFullYear(), pad(wall.getUTCMonth()+1), pad(wall.getUTCDate())].join(" ");
    rollDate(date, clock.travelRate || 0);
    if (!rulerBox) measureRuler();
    simulated.hidden = !scene?.simulated;
    const row = scene?.hours[Math.floor(scene.t / 60)];
    const wind = settings.wind.value, uv = settings.uv.value, rain = settings.weather.value, waves = settings.waves.value;
    weather.hidden = !scene || !settings.forecast.value;
    windSpeed.parentElement.parentElement.hidden = !wind;
    uvIndex.parentElement.parentElement.hidden = !uv;
    rainRate.parentElement.parentElement.hidden = !rain;
    seaLevel.parentElement.parentElement.hidden = !waves;
    const height = scene?.waves ? selectedMarineAt(scene, +clock.currentDate, "height") : null;
    const offset = chartDatumOffset(view.location, settings.chartDatum.value);
    const level = waves && settings.tide.value && scene ? tideReading(scene, series, +clock.currentDate, offset) : "";
    const reading = (element, text) => readings.get(element)(text, clock.travelRate || 0);
    const water = waves && scene ? selectedMarineAt(scene, +clock.currentDate, "seaTemperature") : null;
    const wave = height == null ? "" : height.toFixed(1) + "∼";
    reading(seaLevel, level || wave || "—");
    reading(waveHeight, level ? wave : "");
    reading(seaTemperature, water == null ? "" : water.toFixed(1) + "°");
    setText(seaUnit, !level ? "m" : offset == null ? "m MSL" : "m CD");
    const datum = !level ? "Wave height (m)" : offset == null ? "Level relative to mean sea level (m)" :
      "Estimated height above chart datum (m). Do not use for navigation.";
    if (seaLevel.title !== datum) seaLevel.title = datum;
    reading(windSpeed, row?.speed == null ? "—" : row.speed.toFixed(0));
    setText(windFrom, row?.from == null || !row.speed ? "" : directions[Math.round(row.from / 22.5) % 16]);
    reading(windGust, row?.gust == null ? "" : String(Math.round(row.gust)));
    const range = scene?.daily;
    reading(temperature, scene?.temperature == null ? "—" : String(Math.round(scene.temperature)));
    reading(tempHigh, range?.high ? String(Math.round(range.high.temperature)) : "");
    reading(tempLow, range?.low ? String(Math.round(range.low.temperature)) : "");
    reading(uvHigh, scene?.daily?.uv == null ? "" : String(Math.round(scene.daily.uv)));
    reading(uvLow, scene?.daily?.uvLow == null ? "" : String(Math.round(scene.daily.uvLow)));
    reading(uvIndex, scene?.uv == null ? "—" : String(Math.round(scene.uv)));
    const metres = scene?.visibility;
    reading(visibility, metres == null ? "—" : (metres / 1000).toFixed(1));
    reading(rainRate, row?.rain == null ? "—" : row.rain.toFixed(1));
    const daily = scene?.daily;
    reading(visHigh, daily?.visHigh == null ? "" : (daily.visHigh / 1000).toFixed(1));
    reading(visLow, daily?.visLow == null ? "" : (daily.visLow / 1000).toFixed(1));
    reading(rainHigh, daily?.rainHigh == null ? "" : daily.rainHigh.toFixed(1));
    reading(rainLow, daily?.rainLow == null ? "" : daily.rainLow.toFixed(1));
    setText(skyInfo, !weather.hidden && !row && (!waves || height == null) ? "No hourly weather data" : "");
    conditions.hidden = weather.hidden && !skyInfo.textContent && !series;
    if (!series) return;
    const t = +clock.currentDate;
    const label = series.estimated(t) ? "Estimated tide" : "Tide forecast";
    const lines = [label + " " + (series.height(t) + (offset ?? 0)).toFixed(2) + (offset == null ? " m MSL" : " m CD")];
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
function selectedMarineAt(scene, time, field) {
  return scene.marineRows?.length
    ? marineAt(scene.marineRows, time, field)
    : scene.waves && waveHeightAt(scene.waves, scene.t / 60, field);
}

// Apply the local reference only to displayed heights. The ring uses relative levels.
function chartDatumOffset({lat, lon}, custom = "") {
  if (custom.trim() && Number.isFinite(Number(custom))) return Number(custom);
  return lat === AUCKLAND.lat && lon === AUCKLAND.lon ? 1.94 : null;
}

function tideReading(scene, series, time, offset = null) {
  const raw = series ? series.height(time) : selectedMarineAt(scene, time, "seaLevel");
  if (!Number.isFinite(raw)) return "";
  const level = raw + (offset ?? 0);
  return (series?.estimated(time) ? "≈" : "") + (Math.abs(level) < .05 ? "0.0" : level.toFixed(1));
}

function eventDuration(delta) {
  const days = Math.abs(delta) / DAY_MS;
  return 1000 * Math.max(0.5, Math.min(1, days / 7), days / 365.25);
}

// Blend the normal drag speed into a fixed limit near either ruler edge.
function swipeSpeed(distance, halfWidth) {
  const px = Math.abs(distance);
  if (px < 3) return 0;
  const f = Math.max(0, Math.min(1, (px / halfWidth - .72) / .26));
  const limit = 30 * DAY_MS / 1000;
  const base = Math.min(limit, px * px * 3.6);
  return Math.sign(distance) * (base + (limit - base) * f * f * (3 - 2 * f));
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
