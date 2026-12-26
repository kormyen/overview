"use strict";

function Input(view) {
  const {canvas, timeData} = view;
  const toggle = document.getElementById("settingsToggle");
  const travel = document.getElementById("travel");
  const viewSwitch = document.getElementById("viewModeSwitch");
  const ruler = document.getElementById("timeRuler");
  let rulerBox;
  function measureRuler() {
    rulerBox = ruler.getBoundingClientRect();
  }
  const now = document.getElementById("now");
  const simulated = document.getElementById("simulated");
  const timeline = document.getElementById("timeline");
  const timelineToggle = document.getElementById("timelineToggle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const cover = document.getElementById("timeFade");
  let jump, fade, transition, dismissed = false;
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
  function setCursor(value) {
    if (canvas.style) canvas.style.cursor = value;
  }
  function leaveHover() {
    if (!drag?.globe) setCursor("");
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
    if (event.pointerType !== "mouse" || event.buttons || !view.dial || jump || fade || speed ||
        settings.dialog?.open || timeline.open || view.debug?.open) return leaveHover();
    const swipe = inSliderArea(event);
    if (!swipe && inGlobeDrag(event)) {
      leaveHover();
      setCursor("grab");
      return;
    }
    setCursor("");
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
  const pointers = new Map();
  view.globeZoom = view.globeZoom || 1;
  const readout = new ClockReadout({
    get matches() { return reduced.matches || view.animationPaused || view.lightAnimation || !!view.globePreview; }
  });

  let coast = null;
  let settle = null;
  let cityMove = null;

  function displayedOffset() {
    if (settle) return view.globePreview?.solarOffset ?? settle.from;
    if (view.globePreview?.solarOffset != null) return view.globePreview.solarOffset;
    if (timeData.solarOffset != null) return timeData.solarOffset;
    const zone = settings.zone.value || Intl.DateTimeFormat().resolvedOptions().timeZone;
    return solarOffsetMinutes(timeData.currentDate || new Date(), zone);
  }

  function previewAt(lat, lon, zoom, solarOffset, extra = {}) {
    return {lat, lon, zoom, solarOffset, ...extra};
  }

  function beginSettle(lat, lon, zoom, fromOffset) {
    lon = wrapLongitude(lon);
    const zone = releaseTimezone(lat, lon, settings.zone.value, view.location?.lat, view.location?.lon);
    const to = solarOffsetMinutes(timeData.currentDate || new Date(), zone);
    const delta = shortestOffsetDelta(fromOffset, to);
    if (reduced.matches || Math.abs(delta) < 0.02) {
      settle = null;
      commitGlobe(lat, lon);
      return;
    }
    settle = {lat, lon, zoom, zone, from: fromOffset, to, delta, start: performance.now(), duration: 520};
    view.globePreview = previewAt(lat, wrapLongitude(lon), zoom, fromOffset, {settling: true, zone});
    view.refresh();
  }

  function stepSettle(timestamp) {
    if (typeof readViewMode === "function" && readViewMode() !== "map") {
      settle = null;
      return;
    }
    if (!settle) return;
    const elapsed = timestamp - settle.start;
    const offset = settleOffset(settle.from, settle.to, elapsed, settle.duration);
    if (elapsed >= settle.duration) {
      const finished = settle;
      settle = null;
      commitGlobe(finished.lat, finished.lon);
      return;
    }
    view.globePreview = previewAt(settle.lat, wrapLongitude(settle.lon), settle.zoom, offset, {settling: true, zone: settle.zone});
    view.refresh();
  }
  function cancelCoast(settle) {
    if (!coast) return;
    const current = coast;
    coast = null;
    if (settle) commitGlobe(current.lat, wrapLongitude(current.lon));
    else view.globePreview = null;
  }

  function stop() {
    cityMove = null;
    if (settle) {
      const finished = settle;
      settle = null;
      commitGlobe(finished.lat, finished.lon);
    }
    cancelCoast(true);
    hover = undefined;
    releasedGuide = undefined;
    drag = undefined;
    pointers.clear();
    view.globePreview = null;
    setCursor("");
    turn = previewDelta = speed = 0;
    jump = fade = null;
    if (transition) {
      transition.onfinish = null;
      transition.cancel();
    }
    transition = null;
    now.classList.remove("returning");
  }

  function clampOffset(offset) {
    const realTime = Date.now();
    return Math.max(Date.UTC(1000, 0) - realTime, Math.min(Date.UTC(9999, 0) - realTime, Math.round(offset)));
  }

  function step(direction) {
    // Repeated taps move the destination by whole days, even mid-transition.
    const target = clampOffset((fade?.target ?? jump?.target ?? timeData.offset) + direction * DAY_MS);
    travelTo(target, 1000);
  }

  function stepMonth(direction) {
    const now = Date.now();
    const from = now + (fade?.target ?? jump?.target ?? timeData.offset);
    travelTo(clampOffset(shiftMonth(from, direction, timeData.zone) - now), 1000);
  }

  function travelTo(target, duration, destination, contact) {
    // Repeated taps during the fade change only the pending destination.
    if (fade && !reduced.matches) {
      fade.target = target;
      fade.destination = destination;
      return;
    }
    const opacity = transition ? Number(getComputedStyle(cover).opacity) : 0;
    stop();
    const startTime = performance.now();
    if (reduced.matches) timeData.offset = target;
    else if (view.animationPaused || view.lightAnimation) {
      // The compositor fades the whole clock without drawing intermediate dates.
      const pending = {target, destination};
      fade = pending;
      now.disabled = false;
      transition = cover.animate({opacity: [opacity, 1]}, {duration: 120, fill: "forwards", easing: "ease-in"});
      transition.onfinish = () => {
        if (fade !== pending) return;
        pending.ready = true;
        view.refresh();
      };
      return;
    } else {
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
      const start = Date.now() + timeData.offset;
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
    for (const {time, label, contact} of events.sort((a, b) => a.time - b.time)) {
      const button = document.createElement("button");
      button.dataset.time = time;
      const name = document.createElement("span");
      name.textContent = label;
      const date = document.createElement("time");
      const wall = wallTime(new Date(time), zone);
      date.dateTime = new Date(time).toISOString();
      const hour = document.createElement("span");
      hour.textContent = hm(wall).replace(":", "");
      date.append(wall.toISOString().slice(0, 10).replaceAll("-", " "), " ", hour);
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

  settings.onCitySelected = ({latitude: lat, longitude: lon, timezone, name}) => {
    const from = view.location;
    const fromOffset = displayedOffset();
    toggleSettings();
    const zone = timezone || releaseTimezone(lat, lon);
    settings.setLocation(lat, lon, zone, name);
    if (!from || readViewMode() !== "map" || reduced.matches) return;

    // Save just the destination. Preview frames never trigger location requests.
    const dLat = lat - from.lat, dLon = wrapLongitude(lon - from.lon);
    const distance = Math.hypot(dLat, dLon);
    if (distance < .01) return;
    const toOffset = solarOffsetMinutes(timeData.currentDate || new Date(), settings.zone.value || undefined);
    // Follow the direction of rotation even when DST makes the clock
    // difference slightly more than twelve hours.
    const solarEnd = dragSolarOffset(fromOffset, dLon);
    const delta = solarEnd - fromOffset + shortestOffsetDelta(solarEnd, toOffset);
    cityMove = {from, dLat, dLon, fromOffset, delta,
      start: performance.now(), duration: Math.min(1100, 360 + distance * 5)};
  };

  function stepCityMove(timestamp) {
    if (!cityMove) return;
    const {from, dLat, dLon, fromOffset, delta, start, duration} = cityMove;
    const t = Math.max(0, (timestamp - start) / duration);
    if (t >= 1 || reduced.matches) {
      cityMove = null;
      view.globePreview = null;
      view.refresh();
      return;
    }
    const eased = t * t * (3 - 2 * t);
    view.globePreview = previewAt(from.lat + eased * dLat, wrapLongitude(from.lon + eased * dLon),
      view.globeZoom, fromOffset + eased * delta);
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
    if (jump) now.classList.add("returning");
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
    if (!drag && !event.ctrlKey && !event.metaKey && !event.altKey && !timeline.open &&
        !settings.dialog?.open && !view.debug?.open && inGlobeDrag(event)) {
      event.preventDefault();
      cancelCoast(true);
      const zoom = clampGlobeZoom((view.globeZoom || 1) * Math.exp(-event.deltaY * .002));
      view.globeZoom = zoom;
      view.refresh();
      return;
    }
    if (drag || event.ctrlKey || event.metaKey || event.altKey || timeline.open ||
        settings.dialog?.open || view.debug?.open) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    if (jump || fade || transition || speed || releasedGuide) stop();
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

  function globeOffset(event) {
    if (!view.dial) return null;
    return {x: event.clientX - view.dial.x, y: event.clientY - view.dial.y};
  }

  function inGlobeDrag(event) {
    if (typeof readViewMode !== "function" || readViewMode() !== "map" || !view.dial || !view.location) return false;
    return !inSliderArea(event);
  }

  function publishGlobe() {
    view.globeZoom = drag.zoom;
    drag.solarOffset = dragSolarOffset(drag.startOffset, drag.totalDeltaLon);
    view.globePreview = previewAt(drag.lat, drag.lon, drag.zoom, drag.solarOffset, {zone: drag.originZone});
    view.refresh();
  }

  function anchorGlobe() {
    const points = [...pointers.values()];
    drag.startLat = drag.lat;
    drag.startLon = drag.lon;
    drag.startZoom = drag.zoom;
    drag.baseDeltaLon = drag.totalDeltaLon || 0;
    if (points.length >= 2) {
      drag.startDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      drag.startClientX = (points[0].x + points[1].x) / 2;
      drag.startClientY = (points[0].y + points[1].y) / 2;
    } else if (points.length === 1) {
      drag.startDistance = 0;
      drag.startClientX = points[0].x;
      drag.startClientY = points[0].y;
    }
  }

  function applyGlobeGesture() {
    const points = [...pointers.values()];
    if (!points.length || !Number.isFinite(drag.startLat) || !Number.isFinite(drag.startLon)) return;
    let zoom = drag.startZoom;
    let x = points[0].x, y = points[0].y;
    if (points.length >= 2) {
      zoom = pinchZoom(drag.startZoom, drag.startDistance, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
      x = (points[0].x + points[1].x) / 2;
      y = (points[0].y + points[1].y) / 2;
    }
    const dx = x - drag.startClientX;
    const dy = y - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < 3 && Math.abs(zoom - drag.startZoom) < .01) return;
    beginDrag();
    const next = panGlobeLinear(drag.startLat, drag.startLon, dx, dy, globeDegreesPerPixel(view.dial.globeRadius, zoom));
    drag.lat = next.lat;
    drag.lon = next.lon;
    drag.zoom = zoom;
    drag.totalDeltaLon = drag.baseDeltaLon + next.deltaLon;
    if (points.length > 1) drag.pinched = true;
    drag.samples ??= [];
    const sample = {
      time: performance.now(),
      lat: drag.lat,
      lon: drag.startLon + drag.totalDeltaLon
    };
    const previous = drag.samples[drag.samples.length - 1];
    if (!previous || previous.lat !== sample.lat || previous.lon !== sample.lon) drag.samples.push(sample);
    if (drag.samples.length > 12) drag.samples.shift();
    publishGlobe();
  }

  function liveGlobe() {
    if (settle) return {
      lat: settle.lat, lon: wrapLongitude(settle.lon), zoom: settle.zoom,
      solarOffset: view.globePreview?.solarOffset ?? settle.from
    };
    if (coast) return {
      lat: coast.lat, lon: wrapLongitude(coast.lon), zoom: coast.zoom,
      originLat: coast.originLat, originLon: coast.originLon, originZone: coast.originZone,
      solarOffset: coast.solarOffset
    };
    if (view.globePreview) return {
      lat: view.globePreview.lat, lon: view.globePreview.lon, zoom: view.globePreview.zoom,
      solarOffset: view.globePreview.solarOffset
    };
    return null;
  }

  function pointerDown(event) {
    if (drag?.globe && event.pointerType !== "mouse") {
      pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
      canvas.setPointerCapture?.(event.pointerId);
      anchorGlobe();
      event.preventDefault?.();
      return;
    }
    if (!event.isPrimary || event.button !== 0) return;
    const debug = !!view.debug?.active;
    if (!view.dial) return;
    // Only a valid grab can interrupt inertia. A tap stops at the visible position.
    const held = liveGlobe();
    const movingToCity = !!cityMove;
    coast = settle = null;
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
    const globe = typeof readViewMode === "function" && readViewMode() === "map" && !swipe && !debug && !!view.location && !inSliderArea(event);
    if (hint && hint.swipe === swipe) hover = hint;
    // Keep the return animation running until the new gesture actually moves.
    if (swipe && returning?.swipe) releasedGuide = returning;
    swipeDelta = 0;
    drag = {debug, swipe, pill, globe, startX: event.clientX, touchX: event.clientX, touchY: event.clientY,
      id: event.pointerId, point: globe ? globeOffset(event) : dialPoint(event), moved: false, guideFade: 1,
      lat: held?.lat ?? view.location?.lat, lon: held?.lon ?? view.location?.lon};
    if (globe) {
      pointers.clear();
      pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
      drag.interrupted = !!held && !movingToCity;
      drag.zoom = held?.zoom || view.globeZoom || 1;
      drag.totalDeltaLon = 0;
      drag.startOffset = held?.solarOffset ?? displayedOffset();
      drag.solarOffset = drag.startOffset;
      const zone = held?.originZone || settings.zone.value || Intl.DateTimeFormat().resolvedOptions().timeZone;
      drag.originLat = held?.originLat ?? drag.lat;
      drag.originLon = held?.originLon ?? drag.lon;
      drag.originZone = zone;
      anchorGlobe();
      view.globeZoom = drag.zoom;
      view.globePreview = previewAt(drag.lat, drag.lon, drag.zoom, drag.solarOffset, {zone});
      setCursor("grabbing");
    } else if (held && !movingToCity) commitGlobe(held.lat, held.lon);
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
    if (drag.globe) {
      if (pointers.has(event.pointerId))
        pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
      applyGlobeGesture();
      return;
    }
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
  let handledPointer;
  function pointerMove(event) {
    if (handledPointer === event) return;
    handledPointer = event;
    if (!drag) return updateHover(event);
    if (drag.globe ? !pointers.has(event.pointerId) : event.pointerId !== drag?.id) return;
    if (event.cancelable) event.preventDefault();
    const samples = event.getCoalescedEvents?.();
    move(samples?.length ? samples[samples.length - 1] : event);
  }
  function release(event) {
    if (handledPointer === event) return;
    handledPointer = event;
    if (drag?.globe) {
      if (!pointers.has(event.pointerId)) return;
      if (event.type === "pointerup") move(event);
      if (event.type === "pointercancel") {
        stop();
        view.refresh();
        return;
      }
      dropPointer(pointers, event.pointerId);
      if (pointers.size) {
        anchorGlobe();
        view.refresh();
        return;
      }
    } else if (event.pointerId !== drag?.id) return;
    if (event.type === "pointerup" || event.type === "pointercancel") {
      if (!drag.globe) move(event);
      if (event.type === "pointerup" && !drag.pill && !drag.debug && !drag.moved && !drag.interrupted && !view.debug?.open && toggle.getAttribute("aria-expanded") !== "true") {
        leaveHover();
        dismissed = !dismissed;
        controlsFade = {start: performance.now(), from: controlsOpacity};
      }
    }
    // Keep the final geometry independent of any subsequent swipe inertia.
    const released = performance.now();
    const opacity = drag.moved && !drag.globe && guideOpacity(drag, released);
    if (!reduced.matches && opacity)
      releasedGuide = {...drag, released, opacity, offset: drag.swipe ? rulerOffset(drag, released) : 0};
    const debug = drag.debug;
    const panned = drag.globe && (Math.abs(drag.lat - view.location.lat) > 1e-8 ||
      Math.abs(wrapLongitude(drag.lon - view.location.lon)) > 1e-8);
    if (event.type === "pointerup" && panned && (drag.moved || drag.interrupted)) {
      const velocity = !drag.pinched && !reduced.matches && event.type === "pointerup"
        ? globeReleaseVelocity(drag.samples, performance.now()) : {lat: 0, lon: 0};
      if (velocity.lat || velocity.lon) {
        coast = {
          lat: drag.lat,
          lon: drag.startLon + drag.totalDeltaLon,
          latVelocity: velocity.lat,
          lonVelocity: velocity.lon,
          startLon: drag.startLon,
          originLat: drag.originLat,
          originLon: drag.originLon,
          originZone: drag.originZone,
          zoom: drag.zoom,
          last: performance.now(),
          startOffset: drag.solarOffset,
          solarOffset: drag.solarOffset,
          coastStartLon: drag.startLon + drag.totalDeltaLon
        };
        view.globePreview = previewAt(coast.lat, wrapLongitude(coast.lon), coast.zoom, coast.solarOffset);
      } else beginSettle(drag.lat, drag.lon, drag.zoom, drag.solarOffset ?? displayedOffset());
    } else view.globePreview = null;
    pointers.clear();
    setCursor("");
    if (event.type !== "pointerup" || reduced.matches || debug) speed = 0;
    drag = undefined;
    view.refresh();
  }

  function commitGlobe(lat, lon) {
    const nextLat = Math.round(lat * 1e4) / 1e4;
    const nextLon = Math.round(wrapLongitude(lon) * 1e4) / 1e4;
    const zone = releaseTimezone(nextLat, nextLon, settings.zone.value, view.location?.lat, view.location?.lon);
    settings.setLocation(nextLat, nextLon, zone);
    view.globePreview = null;
    view.refresh();
  }
  for (const target of [canvas, simulated]) {
    target.addEventListener("pointerdown", pointerDown);
    target.addEventListener("pointermove", pointerMove);
    target.addEventListener("pointerup", release);
    target.addEventListener("pointercancel", release);
  }
  // Keep tracking after the finger leaves the globe or the canvas.
  window.addEventListener("pointermove", pointerMove, {passive: false});
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  window.addEventListener("lostpointercapture", release);
  canvas.addEventListener("touchmove", event => {
    if (drag?.globe) event.preventDefault();
  }, {passive: false});
  window.addEventListener("blur", stop);
  window.addEventListener("viewModeChanged", stop);

  function stepCoast(timestamp) {
    if (typeof readViewMode === "function" && readViewMode() !== "map") {
      coast = null;
      return;
    }
    if (!coast) return;
    const dt = Math.min(32, Math.max(0, timestamp - coast.last));
    coast.last = timestamp;
    const next = coastGlobeStep(coast, dt || 16);
    coast.lat = next.lat;
    coast.lon = next.lon;
    coast.latVelocity = next.latVelocity;
    coast.lonVelocity = next.lonVelocity;
    coast.solarOffset = dragSolarOffset(coast.startOffset, coast.lon - coast.coastStartLon);
    if (!next.moving) {
      const finished = coast;
      coast = null;
      beginSettle(finished.lat, finished.lon, finished.zoom, finished.solarOffset);
      return;
    }
    view.globePreview = previewAt(coast.lat, wrapLongitude(coast.lon), coast.zoom, coast.solarOffset);
    view.refresh();
  }

  this.advance = timestamp => {
    stepCityMove(timestamp);
    stepCoast(timestamp);
    stepSettle(timestamp);
    // Read before the frame writes. Mobile viewport changes can settle over
    // multiple frames after rotation or browser toolbar changes.
    if (rulerBox) measureRuler();
    // Set the offset before measuring movement. A cut has no angular speed.
    if (fade?.ready) {
      timeData.offset = clampOffset(fade.destination == null ? fade.target : fade.destination - Date.now());
      fade = null;
      transition.cancel();
      transition = cover.animate({opacity: [1, 0]}, {duration: 180, easing: "ease-out"});
      transition.onfinish = () => { transition = null; };
    }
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
      if (!reduced.matches && !view.animationPaused && !view.lightAnimation) timeData.spinBlur = swipeBlur(speed, swipeDelta);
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
    return !!jump || !!drag || !!speed || !!cityMove || !!coast || !!settle || !!releasedGuide || !!controlsFade || !!hovering;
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
    if (!radial || radial.globe || (!radial.swipe && (!radial.point || !radial.guideFade))) return;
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
    const arcRadius = deadZone / 2;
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

  this.readout = (clock, series, scene, update = true) => {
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
    if (travel.inert !== inactive) toggle.inert = travel.inert = viewSwitch.inert = inactive;
    // Keep both readouts in layout so rotation can fit the dial while they are invisible.
    const concealed = showSettings || (dismissed && !controlsFade);
    travel.classList.toggle("concealed", concealed);
    now.disabled = !clock.offset && !jump && !fade;
    if (concealed) {
      rulerBox = null;
      return;
    }
    if (!rulerBox) measureRuler();
    simulated.hidden = !scene?.simulated;
    if (update || this.lastScene !== scene || view.globePreview) readout.update(clock, series, scene, view.globePreview || view.location);
    this.lastScene = scene;
  };
}
