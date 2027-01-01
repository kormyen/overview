"use strict";

function Overview() {
  const canvas = this.canvas = document.createElement("canvas");
  canvas.id = "overview";
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  const clock = this.timeData = new TimeGregorian(new Date());
  clock.offset = 0;
  const sun = new SunCalcWrapper();
  const tide = new StormglassWrapper();
  const shared = new DrawShared();
  let staticKey, guide;
  const invalidate = () => {
    staticKey = null;
    this.refresh();
  };
  const sky = new DrawSky(shared, invalidate);
  this.globeStyle = readGlobeStyle(localStorage);
  const highlights = navigator.gpu && new DialHighlights(canvas, invalidate);
  const forecast = this.forecast = new SkyForecast();
  const events = new SkyEvents();
  const debug = this.debug = new SkyDebug(invalidate);
  let quality = new RenderQuality(settings.quality);
  const loading = document.getElementById("loading");
  let startup = new StartupCheck(), revealTimer;
  let ambient = false;
  const preview = document.getElementById("exitPreview");
  preview.onclick = () => debug.setOpen(false);
  const yearMarks = new DialLayer();
  const year = new DrawSun(shared, .46, 2, .03, .015, .0075);
  let width, height, ratio, input, timer, frame;
  let bleed = 0;
  function centreSky() {
    if (bleed && scrollY !== bleed && !document.querySelector("dialog[open]")) {
      window.scrollTo(0, bleed);
    }
  }
  const theme = document.querySelector('meta[name="theme-color"]');
  let sample, nextTint = 0;
  let dialogOpen = false;

  // Some mobile browsers tint both bars from a single page colour.
  function tintBrowser(now) {
    if (!bleed || now < nextTint) return;
    nextTint = now + 500;
    if (!sample) {
      const strip = document.createElement("canvas");
      strip.width = 32;
      strip.height = 2;
      sample = strip.getContext("2d", {willReadFrequently: true});
    }
    const source = document.getElementById("lightSky") || canvas;
    const edge = Math.round(source.height * bleed / (height + 2 * bleed));
    sample.drawImage(source, 0, edge, source.width, 1, 0, 0, 32, 1);
    sample.drawImage(source, 0, source.height - edge - 1, source.width, 1, 0, 1, 32, 1);
    const pixels = sample.getImageData(0, 0, 32, 2).data;
    const rgb = [0, 0, 0];
    for (let i = 0; i < pixels.length; i += 4) {
      for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels[i + channel];
    }
    // Match the panel backdrop where the browser draws a solid bar.
    if (dialogOpen) {
      const alpha = matchMedia("(prefers-reduced-transparency: reduce)").matches ? .72 : .38;
      for (const [i, shade] of [6, 10, 18].entries())
        rgb[i] = rgb[i] * (1 - alpha) + shade * 64 * alpha;
    }
    const color = "#" + rgb.map(sum => Math.round(sum / 64).toString(16).padStart(2, "0")).join("");
    if (theme.content === color) return;
    document.documentElement.style.setProperty("--sky-edge", color);
    theme.content = color;
  }

  // Measure only on layout changes. Keep the dial steady while the UI fades.
  const when = document.getElementById("when");
  const conditions = document.getElementById("conditions");
  let layoutDirty = true, dialLimit = Infinity, rulerCenter, swipeTop;
  const observer = new ResizeObserver(() => {
    layoutDirty = true;
    this.refresh();
  });
  observer.observe(when);
  observer.observe(conditions);

  function fitDial(fitMapToControls) {
    if (layoutDirty) {
      const time = when.getBoundingClientRect();
      const weather = conditions.getBoundingClientRect();
      rulerCenter = time.left + time.width / 2;
      swipeTop = time.top; // The digital time is the first row of #when.
      const clearance = width > height
        ? Math.min(width / 2 - time.right, conditions.hidden ? Infinity : weather.left - width / 2)
        : Math.min(time.top - height / 2, height / 2 - weather.bottom);
      // Allow for the outer year marks and a gap between the dial and text.
      dialLimit = Math.max(1, (clearance - Math.min(24, height * .025)) / .46);
      layoutDirty = false;
    }
    // Clock text may overlap the dial in short in-app browsers.
    const size = Math.min(width, height, fitMapToControls ? dialLimit : Infinity);
    if (shared.size?.height !== size) {
      shared.setSize({height: size});
      year.setLineWidth(Math.max(1, size / 512));
    }
    return size;
  }

  let scene, series, lastSecond, lastMinute, dirty = true;
  let restoreAt = 0;
  function resize(timestamp) {
    // Keep CSS coordinates and the HTML readout unchanged. Avoid reallocating
    // the canvas on brief pauses between pointer samples or direction changes.
    if (devicePixelRatio > 2 && Math.abs(clock.travelRate) > 3600) restoreAt = timestamp + 180;
    const scale = timestamp < restoreAt ? Math.min(2, devicePixelRatio) : devicePixelRatio;
    if (width === innerWidth && height === innerHeight && ratio === scale) return;
    width = innerWidth;
    height = innerHeight;
    // Draw behind translucent mobile browser bars without moving the dial or hit targets.
    bleed = matchMedia("(pointer: coarse)").matches
      ? Math.max(0, Math.min(120, screen.height - height)) : 0;
    const skyHeight = height + 2 * bleed;
    document.body.style.setProperty("--sky-bleed", bleed + "px");
    document.body.style.setProperty("--sky-height", skyHeight + "px");
    document.documentElement.classList.toggle("sky-scroll", bleed > 0);
    centreSky();
    ratio = scale;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(skyHeight * ratio);
    canvas.style.width = width + "px";
    ctx.setTransform(ratio, 0, 0, ratio, 0, bleed * ratio);
    layoutDirty = true;
  }

  const draw = timestamp => {
    frame = null;
    if (document.hidden) return;
    const editing = state.mode === globals.MODE_SETTINGS;
    if (settings.quality !== quality.mode) {
      const focused = quality.focused;
      quality = new RenderQuality(settings.quality);
      quality.setFocused(focused, timestamp);
    }
    const motion = sky.animationEnabled();
    const enabled = quality.automatic && motion;
    const probing = startup && enabled && quality.focused && !editing && !debug.active;
    if (probing && quality.light && quality.skip(timestamp, true)) {
      frame = requestAnimationFrame(draw);
      return;
    }
    if (startup && (!probing || startup.finished(timestamp, quality))) startup = null;
    if (editing || startup) quality.last = null;
    else if (enabled) quality.sample(timestamp, ambient, true);
    else if (quality.automatic) quality.reset();
    if (!startup && quality.skip(timestamp, ambient, editing)) {
      frame = requestAnimationFrame(draw);
      return;
    }
    const started = performance.now();
    const active = input.advance(timestamp);
    const now = Date.now();
    const globePreview = this.globePreview;
    const mapMode = readViewMode() === "map";
    clock.update(mapMode && globePreview?.zone || settings.zone.value || undefined, now,
      mapMode ? globePreview?.solarOffset ?? null : null);
    const coordinate = (field, limit) => {
      const value = Number(field.value);
      return Number.isFinite(value) && Math.abs(value) <= limit ? value : field.defaultValue;
    };
    const lat = coordinate(settings.latitude, 90), lon = coordinate(settings.longitude, 180);
    this.location = {lat, lon};
    const globe = mapMode ? (globePreview || this.location) : this.location;
    sky.globeLocation = globe;
    sky.globeZoom = mapMode ? (globePreview?.zoom || this.globeZoom || 1) : 1;
    sky.globeStyle = this.globeStyle;
    sky.dragging = mapMode && !!globePreview;
    this.animationPaused = !motion || quality.paused;
    this.lightAnimation = quality.light && !this.animationPaused;
    const cached = this.animationPaused || this.lightAnimation;
    const second = Math.floor(+clock.currentDate / 1000);
    const update = dirty || second !== lastSecond || clock.travelRate || clock.jumping || debug.minute !== lastMinute || (mapMode && !!globePreview);
    if (update) {
      dirty = false;
      lastSecond = second;
      lastMinute = debug.minute;
      sun.updateGregorian(clock, globe.lat, globe.lon);
      const locating = mapMode && !!globePreview;
      if (!locating) forecast.update(lat, lon, now, invalidate, editing || debug.active);
      preview.hidden = debug.open || editing || !debug.active;
      if (debug.index === "extreme") preview.textContent = "Preview · " + debug.extreme + " · Return to clock";
      else if (debug.active) preview.textContent = SKY_EXAMPLES[debug.index] + " · Return to clock";
      const key = !debug.active && settings.tide.value ? settings.stormglassKey.value.trim() : "";
      if (!locating && !editing && !debug.active) {
        tide.updateTides(lat, lon, key, now)?.then(invalidate);
      }
      const matching = !locating && key && tide.key === key && tide.location === [Number(lat), Number(lon)].join(",");
      series = matching && tide.result?.covers(+clock.currentDate) ? tide.result : null;
      const status = tide.status || "";
      if (settings.tideStatus.textContent !== status) settings.tideStatus.textContent = status;
      scene = debug.active ? debug.scene() :
        events.current(clock, globe.lat, globe.lon, sun.result, forecast, now, {mapMode, locating});
      const message = debug.active ? "" :
        scene.simulated ? (forecast.status || "This date is outside the forecast. Weather is simulated.") :
        scene.saved ? "Showing the last forecast saved on this device." :
        forecast.status || (!scene.hours.some(Boolean) ? "No forecast for this day." : "");
      if (settings.weatherStatus.textContent !== message) settings.weatherStatus.textContent = message;
    }
    resize(timestamp);
    const x = width / 2, y = height / 2;
    input.readout(clock, series, scene, update);
    const size = fitDial(mapMode && !debug.active);
    this.dial = {x, y, height, rulerCenter: width > height && !debug.active ? rulerCenter : x,
      deadZone: size * .07, radius: size * 228 / SKY_SIZE,
      globeRadius: size * 228 / SKY_SIZE, globeDragRadius: size * SKY_TRACK_RADIUS / SKY_SIZE,
      swipeTop};
    // The visible bitmap is the cache for stars, lighting, water, wind and
    // weather. Guide motion must not invalidate it or duplicate that bitmap.
    const minute = Math.floor(+clock.currentDate / 60000);
    const key = cached && !clock.travelRate && !clock.spinBlur ?
      [this.lightAnimation, minute, clock.offset, width, height, ratio, size, lat, lon, globe.lat, globe.lon, clock.zone, clock.solarOffset, debug.minute,
        scene.kind, scene.shadow?.amount, editing, settings.year.value, settings.wind.value,
        settings.timeOfDay.value, settings.uv.value,
        settings.weather.value, settings.tide.value, settings.waves.value,
        readViewMode(), sky.globeZoom, sky.globeStyle.bands,
        sky.globeStyle.filled, sky.globeStyle.opacity, sky.globeStyle.sunlight,
        sky.globeStyle.lineWidth, sky.globeStyle.dot].join("/") : null;
    let fading = false;
    const rebuild = !key || key !== staticKey;
    if (rebuild) {
      staticKey = key;
      ctx.clearRect(0, -bleed, width, height + 2 * bleed);
      ctx.save();
      ctx.translate(0, -bleed);
      const effects = highlights?.begin(size * ratio / SKY_SIZE, mapMode);
      fading = sky.display(ctx, x, y + bleed, clock, scene, series, 180, quality.effects, cached, this.lightAnimation, effects);
      ctx.restore();
      const blackout = sky.blackout;
      const uiOpacity = 1 - .5 * blackout;
      if (settings.year.value && !debug.active) {
        ctx.save();
        ctx.globalAlpha = uiOpacity;
        const yearKey = clock.travelRate ? null : [clock.day, size].join("/");
        yearMarks.draw(ctx, x, y, size * .48, yearKey, target => year.display(target, x, y, clock));
        ctx.restore();
      }
      if (blackout !== this.blackout) {
        this.blackout = blackout;
        document.body.classList.toggle("eclipse-fade", blackout > 0);
        document.body.style.setProperty("--eclipse-ui-opacity", uiOpacity);
      }
    }
    if (this.lightAnimation) sky.animateLight(timestamp);
    if (cached) {
      if (!guide) {
        guide = document.createElement("canvas");
        guide.id = "staticGuide";
        document.body.append(guide);
      }
      const density = Math.min(2, ratio);
      const w = Math.round(width * density), h = Math.round(height * density);
      if (guide.width !== w || guide.height !== h) {
        guide.width = w;
        guide.height = h;
        guide.style.width = width + "px";
        guide.style.height = height + "px";
      }
      if (rebuild || !ambient || active) {
        const overlay = guide.getContext("2d");
        overlay.setTransform(density, 0, 0, density, 0, 0);
        overlay.clearRect(0, 0, width, height);
        input.drawGuide(overlay, sky.marker);
      }
    } else {
      guide?.remove();
      guide = null;
      input.drawGuide(ctx, sky.marker);
    }
    // The HDR pass copies the complete frame, including guides drawn directly on the clock.
    if (rebuild || this.lightAnimation) {
      if (!mapMode) highlights?.draw(size * ratio / SKY_SIZE, sky, rebuild);
      tintBrowser(timestamp);
    }
    if (!startup && loading.isConnected) {
      if (sky.loadingWeather()) {
        // A stalled image request must never block access to the clock.
        revealTimer ??= setTimeout(() => loading.remove(), 350);
      } else {
        clearTimeout(revealTimer);
        loading.remove();
      }
    }
    const total = performance.now() - started;
    if (!editing && quality.focused) {
      const cost = rebuild ? sky.cost : {};
      if (!cached) quality.record(cost, total);
      debug.measure(timestamp, quality, total, cost, this.animationPaused);
    }
    if (startup || this.lightAnimation || active || fading || timestamp < restoreAt) {
      ambient = !active && !clock.travelRate && timestamp >= restoreAt && !frame;
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    } else {
      quality.reset();
      let delay = 1000;
      if (this.animationPaused) {
        delay = 60000 - ((+clock.currentDate % 60000 + 60000) % 60000);
        if (scene.shadow || series) delay = Math.min(delay, 1000);
        if (quality.paused && enabled && quality.focused && !editing)
          delay = Math.min(delay, debug.open ? 1000 : Infinity, Math.max(1, quality.retryAt - timestamp));
      }
      timer = setTimeout(() => {
        this.refresh();
        ambient = true;
      }, delay);
    }
  };

  this.refresh = () => {
    dirty = true;
    ambient = false;
    clearTimeout(timer);
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  };

  this.start = controls => {
    input = controls;
    window.addEventListener("resize", invalidate);
    window.addEventListener("scroll", centreSky, {passive: true});
    window.addEventListener("pageshow", centreSky);
    document.addEventListener("close", centreSky, true);
    const panels = document.querySelectorAll(".clock-card");
    const panelTint = new MutationObserver(() => {
      dialogOpen = document.querySelector(".clock-card[open]") !== null;
      nextTint = 0;
      tintBrowser(performance.now());
    });
    for (const panel of panels) panelTint.observe(panel, {attributes: true, attributeFilter: ["open"]});
    settings.container.addEventListener("input", invalidate);
    settings.container.addEventListener("change", invalidate);
    settings.container.addEventListener("click", invalidate);
    const updateFocus = () => {
      const focused = !document.hidden && document.hasFocus();
      quality.setFocused(focused, performance.now());
      debug.sample = null;
      this.refresh();
    };
    window.addEventListener("blur", updateFocus);
    window.addEventListener("focus", updateFocus);
    document.addEventListener("visibilitychange", updateFocus);
    updateFocus();
  };
}
