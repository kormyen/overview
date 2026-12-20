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
  const sky = new DrawSky(shared);
  const forecast = this.forecast = new SkyForecast();
  const events = new SkyEvents();
  const debug = this.debug = new SkyDebug(() => this.refresh());
  const preview = document.getElementById("exitPreview");
  preview.onclick = () => debug.setOpen(false);
  const year = new DrawSun(shared, .46, 2, .03, .015, .0075);
  let width, height, ratio, input, timer, frame;

  // Measure only on layout changes. Keep the dial steady while the UI fades.
  const when = document.getElementById("when");
  const conditions = document.getElementById("conditions");
  let layoutDirty = true, dialLimit = Infinity, rulerCenter;
  const observer = new ResizeObserver(() => {
    layoutDirty = true;
    this.refresh();
  });
  observer.observe(when);
  observer.observe(conditions);

  function fitDial(showControls) {
    if (layoutDirty) {
      const time = when.getBoundingClientRect();
      const weather = conditions.getBoundingClientRect();
      rulerCenter = time.left + time.width / 2;
      const clearance = width > height
        ? Math.min(width / 2 - time.right, conditions.hidden ? Infinity : weather.left - width / 2)
        : Math.min(time.top - height / 2, height / 2 - weather.bottom);
      // Allow for the outer year marks and a gap between the dial and text.
      dialLimit = Math.max(1, (clearance - Math.min(24, height * .025)) / .46);
      layoutDirty = false;
    }
    const size = Math.min(width, height, showControls ? dialLimit : Infinity);
    if (shared.size?.height !== size) {
      shared.setSize({height: size});
      year.setLineWidth(Math.max(1, size / 512));
    }
    return size;
  }

  let restoreAt = 0;
  function resize(timestamp) {
    // Keep CSS coordinates and the HTML readout unchanged. Avoid reallocating
    // the canvas on brief pauses between pointer samples or direction changes.
    if (devicePixelRatio > 2 && Math.abs(clock.travelRate) > 3600) restoreAt = timestamp + 180;
    const scale = timestamp < restoreAt ? Math.min(2, devicePixelRatio) : devicePixelRatio;
    if (width === innerWidth && height === innerHeight && ratio === scale) return;
    width = innerWidth;
    height = innerHeight;
    ratio = scale;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    layoutDirty = true;
  }

  const draw = timestamp => {
    frame = null;
    const active = input.advance(timestamp);
    const now = Date.now();
    clock.update(settings.zone.value || undefined, now);
    const coordinate = (field, limit) => {
      const value = Number(field.value);
      return Number.isFinite(value) && Math.abs(value) <= limit ? value : field.defaultValue;
    };
    const lat = coordinate(settings.latitude, 90), lon = coordinate(settings.longitude, 180);
    this.location = {lat, lon};
    sun.updateGregorian(clock, lat, lon);
    const editing = state.mode === globals.MODE_SETTINGS;
    forecast.update(lat, lon, now, this.refresh, editing || debug.active);
    preview.hidden = debug.open || editing || !debug.active;
    if (debug.index === "extreme") preview.textContent = "Preview · " + debug.extreme + " · Return to clock";
    else if (debug.active) preview.textContent = SKY_EXAMPLES[debug.index] + " · Return to clock";
    const key = !debug.active && settings.tide.value ? settings.stormglassKey.value.trim() : "";
    if (!editing && !debug.active) {
      tide.updateTides(lat, lon, key, now)?.then(this.refresh);
    }
    const matching = key && tide.key === key && tide.location === [Number(lat), Number(lon)].join(",");
    const series = matching && tide.result?.covers(+clock.currentDate) ? tide.result : null;
    const status = tide.status || "";
    if (settings.tideStatus.textContent !== status) settings.tideStatus.textContent = status;
    resize(timestamp);
    ctx.clearRect(0, 0, width, height);
    const x = width / 2, y = height / 2;
    const scene = debug.active ? debug.scene() :
      events.current(clock, lat, lon, sun.result, forecast, now);
    const message = debug.active ? "" :
      scene.simulated ? (forecast.status || "This date is outside the forecast. Weather is simulated.") :
      scene.saved ? "Showing the last forecast saved on this device." :
      forecast.status || (!scene.hours.some(Boolean) ? "No forecast for this day." : "");
    if (settings.weatherStatus.textContent !== message) settings.weatherStatus.textContent = message;
    input.readout(clock, series, scene);
    const size = fitDial(!debug.active);
    this.dial = {x, y, height, rulerCenter: width > height && !debug.active ? rulerCenter : x,
      deadZone: size * .07, radius: size * 228 / SKY_SIZE,
      swipeTop: y + size * 202 / SKY_SIZE};
    const fading = sky.display(ctx, x, y, clock, scene, series, 180);
    const blackout = sky.blackout;
    const uiOpacity = 1 - .5 * blackout;
    if (settings.year.value && !debug.active) {
      ctx.save();
      ctx.globalAlpha = uiOpacity;
      year.display(ctx, x, y, clock);
      ctx.restore();
    }
    if (blackout !== this.blackout) {
      this.blackout = blackout;
      document.body.classList.toggle("eclipse-fade", blackout > 0);
      document.body.style.setProperty("--eclipse-ui-opacity", uiOpacity);
    }
    input.drawGuide(ctx, sky.marker);
    if (active || fading || timestamp < restoreAt) this.refresh();
    else timer = setTimeout(this.refresh, 1000);
  };

  this.refresh = () => {
    clearTimeout(timer);
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  };

  this.start = controls => {
    input = controls;
    window.addEventListener("resize", this.refresh);
    document.addEventListener("visibilitychange", this.refresh);
    this.refresh();
  };
}
