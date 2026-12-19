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
    const lat = settings.latitude.value, lon = settings.longitude.value;
    sun.updateGregorian(clock, lat, lon);
    const key = settings.tide.value ? settings.stormglassKey.value.trim() : "";
    if (state.mode !== globals.MODE_SETTINGS) {
      tide.updateTides(lat, lon, key, now)?.then(this.refresh);
    }
    const matching = key && tide.key === key && tide.location === [Number(lat), Number(lon)].join(",");
    const series = matching && tide.result?.covers(+clock.currentDate) ? tide.result : null;
    const status = tide.status || "";
    if (settings.tideStatus.textContent !== status) settings.tideStatus.textContent = status;
    resize();
    ctx.clearRect(0, 0, width, height);
    const x = available / 2, y = height / 2;
    const orbit = settings.earthRotate.value ?
      -360 * (clock.currentDaysIntoYear - 1 + clock.currentDayPercentage) / clock.currentYearsTotalDays : 0;
    const rotation = orbit + (settings.midnightTop.value ? 0 : 180);
    if (series) water.display(ctx, x, y, clock, series, rotation, .35, .45);
    if (settings.timeOfDay.value) earth.display(ctx, x, y, clock, rotation, sun.result);
    if (settings.moon.value) {
      moon.updateGregorian(clock.currentDate);
      const pos = shared.calcOrbitLocation(x, y, orbit - 360 * moon.currentLuationPercentage, .31);
      lunar.display(ctx, pos.x, pos.y, .025 * shared.size.height, moon.currentLuationPercentage,
        orbit, settings.colorSecondary, settings.colorBackground, settings.colorBackground);
    }
    if (settings.year.value) year.display(ctx, x, y, clock, settings.colorPrimary, settings.colorSecondary, settings.colorTertiary);
    input.readout(clock, series, active);
    if (active) this.refresh();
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
