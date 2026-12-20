"use strict";

function Overview() {
  const canvas = this.canvas = document.createElement("canvas");
  canvas.id = "overview";
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  const clock = this.timeData = new TimeGregorian(new Date());
  clock.offset = 0;
  const moon = new OverviewMoon();
  const sun = new SunCalcWrapper();
  const tide = new StormglassWrapper();
  const shared = new DrawShared();
  const sky = new DrawSky(shared);
  const forecast = this.forecast = new SkyForecast();
  const events = new SkyEvents();
  const debug = this.debug = new SkyDebug(() => this.refresh());
  const preview = document.getElementById("exitPreview");
  preview.onclick = () => {
    if (debug.active) return debug.setOpen(false);
    settings.sample.value = "";
    clock.offset = 0;
    this.refresh();
  };
  const year = new DrawSun(shared, .46, 2, .02, .01, .005);
  const earth = new DrawEarth(shared, new DrawSunlight(shared), .25, 2, .02, .01, .005);
  const lunar = new DrawMoon(shared);
  const water = new DrawTide(shared);
  let width, height, ratio, available, input, timer, frame;

  function resize() {
    const panel = state.mode === globals.MODE_SETTINGS ? settings.container.offsetWidth : 0;
    const space = window.innerWidth - panel || window.innerWidth;
    if (width === innerWidth && height === innerHeight && ratio === devicePixelRatio && available === space) return;
    width = innerWidth;
    height = innerHeight;
    available = space;
    ratio = devicePixelRatio;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const size = Math.min(space, height);
    shared.setSize({height: size});
    earth.lineWidth = Math.max(1, size / 512);
    year.setLineWidth(earth.lineWidth);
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
    const modern = debug.active || settings.sky.value;
    const sample = debug.active || (modern && settings.sample.value !== "");
    const editing = state.mode === globals.MODE_SETTINGS;
    forecast.update(lat, lon, now, this.refresh, editing || sample);
    debug.toggle.hidden = editing;
    preview.hidden = debug.open || editing || !sample;
    if (debug.index === "extreme") preview.textContent = "Preview · " + debug.extreme + " · Return to clock";
    else if (debug.active) preview.textContent = SKY_EXAMPLES[debug.index] + " · Return to clock";
    else if (sample) preview.textContent = "Preview · " + SKY_EXAMPLES[settings.sample.value] + " · Back to live";
    const key = !sample && settings.tide.value ? settings.stormglassKey.value.trim() : "";
    if (!editing && !sample) {
      tide.updateTides(lat, lon, key, now)?.then(this.refresh);
    }
    const matching = key && tide.key === key && tide.location === [Number(lat), Number(lon)].join(",");
    const series = matching && tide.result?.covers(+clock.currentDate) ? tide.result : null;
    const status = tide.status || "";
    if (settings.tideStatus.textContent !== status) settings.tideStatus.textContent = status;
    resize();
    ctx.clearRect(0, 0, width, height);
    const portrait = modern && !sample && width <= height;
    const x = available / 2, y = height * (portrait ? (width / height < 2 / 3 ? .416 : .44) : .5);
    const size = Math.min(available, height);
    this.dial = {x, y, height, deadZone: size * .07, swipeTop: y + size * (modern ? 202 / SKY_SIZE : .46)};
    const orbit = settings.earthRotate.value ?
      -360 * (clock.currentDaysIntoYear - 1 + clock.currentDayPercentage) / clock.currentYearsTotalDays : 0;
    const rotation = orbit + (settings.midnightTop.value ? 0 : 180);
    let scene, fading = false;
    settings.weatherStatus.hidden = !modern;
    if (modern) {
      scene = debug.active ? debug.scene() : sample ? exampleScene(Number(settings.sample.value)) :
        events.current(clock, lat, lon, sun.result, forecast, now);
      const message = sample ? "Illustration only. Close settings to preview." :
        forecast.status || (!scene.hours.some(Boolean) ? "No forecast for this day." : "Hourly weather model · Wind in knots");
      if (settings.weatherStatus.textContent !== message) settings.weatherStatus.textContent = message;
      fading = sky.display(ctx, x, y, clock, scene, series, rotation, height);
    } else {
      sky.hideWeather();
      if (series) water.display(ctx, x, y, clock, series, rotation, .35, .45);
      if (settings.timeOfDay.value) earth.display(ctx, x, y, clock, rotation, sun.result);
      if (settings.moon.value) {
        moon.updateGregorian(clock.currentDate);
        const pos = shared.calcOrbitLocation(x, y, orbit - 360 * moon.currentLuationPercentage, .31);
        lunar.display(ctx, pos.x, pos.y, .025 * shared.size.height, moon.currentLuationPercentage,
          orbit, settings.colorSecondary, settings.colorBackground, settings.colorBackground);
      }
    }
    const blackout = modern ? sky.blackout : 0;
    const uiOpacity = 1 - .5 * blackout;
    if (settings.year.value && !sample) {
      ctx.save();
      ctx.globalAlpha = uiOpacity;
      year.display(ctx, x, y, clock, settings.colorPrimary, settings.colorSecondary, settings.colorTertiary);
      ctx.restore();
    }
    if (blackout !== this.blackout) {
      this.blackout = blackout;
      document.body.classList.toggle("eclipse-fade", blackout > 0);
      document.body.style.setProperty("--eclipse-ui-opacity", uiOpacity);
    }
    input.drawGuide(ctx);
    input.readout(clock, series, active, scene);
    if (active || fading) this.refresh();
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
