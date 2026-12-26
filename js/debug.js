"use strict";

// These comparisons use fixed examples. They never change saved preferences.
class SkyDebug {
  open = false;
  index = null;
  minute = null;
  category = "Events";
  styles = {
    Clouds: [
      [null, "Original"], ["gold", "Golden cumulus"], ["silver", "Silver lining"],
      ["broken", "Broken cover"], ["veil", "High veil"], ["front", "Storm front"],
      ["cells", "Cloud islands"], ["mist", "Soft overcast"], ["sunset", "Sunlit haze"]
    ]
  };
  extreme = "Blizzard";
  selection = {Clouds: 0};

  constructor(refresh) {
    this.refresh = refresh;
    this.toggle = document.getElementById("debugToggle");
    this.history = [];
    this.chart = document.getElementById("frameHistory");
    this.times = document.getElementById("effectTimes");
    this.stats = document.getElementById("renderStats");
    this.panel = document.getElementById("debugPanel");
    document.getElementById("closeLabs").onclick = () => this.setOpen(false);
    this.events = document.getElementById("eventButtons");
    this.picker = document.getElementById("stylePicker");
    this.time = document.getElementById("debugTime");
    this.name = document.getElementById("debugStyle");
    this.extremes = document.getElementById("extremeButtons");
    this.preview = document.getElementById("extremePreview");
    this.preview.onclick = () => this.setOpen(false, "extreme");
    for (const name of Object.keys(EXTREME_STYLES)) {
      const button = document.createElement("button");
      button.textContent = name;
      button.onclick = () => {
        this.extreme = name;
        this.setOpen(true);
      };
      this.extremes.append(button);
    }
    this.tabs = ["Events", "Extreme", "Clouds", "Globe"].map(category => {
      const button = document.getElementById("debug" + category);
      button.onclick = () => {
        this.category = category;
        this.setOpen(true);
      };
      return button;
    });
    SKY_EXAMPLES.forEach((label, i) => {
      const button = document.createElement("button");
      button.textContent = label.split(" · ")[0];
      button.onclick = () => this.setOpen(false, i);
      this.events.append(button);
    });
    document.getElementById("debugPrev").onclick = () => this.step(-1);
    document.getElementById("debugNext").onclick = () => this.step(1);
    this.setupGlobeControls();
  }

  setupGlobeControls() {
    const mask = document.getElementById("globeMask");
    const fade = document.getElementById("globeFade");
    const opacity = document.getElementById("globeOpacity");
    const bands = document.getElementById("globeBands");
    const filled = document.getElementById("globeFilled");
    const sunlight = document.getElementById("globeSunlight");
    const line = document.getElementById("globeLine");
    const dot = document.getElementById("globeDot");
    const show = style => {
      mask.value = style.mask;
      fade.value = style.fade;
      opacity.value = style.opacity;
      bands.checked = style.bands;
      filled.checked = style.filled;
      sunlight.value = style.sunlight;
      line.value = style.lineWidth;
      dot.checked = style.dot;
      document.getElementById("globeMaskValue").textContent = style.mask.toFixed(2) + "× tide ring";
      document.getElementById("globeFadeValue").textContent = style.fade.toFixed(2);
      document.getElementById("globeOpacityValue").textContent = Math.round(style.opacity * 100) + "%";
      document.getElementById("globeSunlightValue").textContent = Math.round(style.sunlight * 100) + "%";
      document.getElementById("globeLineValue").textContent = style.lineWidth.toFixed(1) + " px";
    };
    const apply = () => {
      const style = {
        mask: clampGlobeMask(mask.value),
        fade: clampGlobeFadeDistance(fade.value),
        opacity: clampGlobeOpacity(opacity.value),
        bands: bands.checked,
        filled: filled.checked,
        sunlight: clampGlobeOpacity(sunlight.value),
        lineWidth: clampGlobeLineWidth(line.value),
        dot: dot.checked
      };
      writeGlobeStyle(localStorage, style);
      if (window.overview) window.overview.globeStyle = style;
      show(style);
      this.refresh();
    };
    for (const input of [mask, fade, opacity, bands, filled, sunlight, line, dot]) input.oninput = apply;
    this.resetGlobe = () => {
      const style = resetGlobeStyle(localStorage);
      if (window.overview) window.overview.globeStyle = style;
      show(style);
      this.refresh();
    };
    document.getElementById("globeReset").onclick = this.resetGlobe;
    show(readGlobeStyle(localStorage));
  }

  get active() { return this.open || this.index != null; }

  measure(now, quality, total, cost, paused) {
    if (paused) {
      this.sample = null;
      if (this.open) {
        this.stats.textContent = "Static · Low performance";
        this.times.textContent = settings.lowPerformance.value ? "Always on" : "Animation check in " + Math.max(0, Math.ceil((quality.retryAt - now) / 1000)) + " s";
      }
      return;
    }
    const s = this.sample;
    if (!s || now - s.last > 500) {
      if (this.open) this.stats.textContent = s ? "Idle" : "Measuring…";
      this.sample = {start: now, last: now, frames: [], total: 0, costs: {}};
      return;
    }
    s.frames.push(now - s.last);
    s.last = now;
    s.total += total;
    for (const name in cost) s.costs[name] = (s.costs[name] || 0) + cost[name];
    const duration = now - s.start;
    if (duration < 1000) return;
    this.sample = {start: now, last: now, frames: [], total: 0, costs: {}};
    const count = s.frames.length, fps = Math.round(1000 * count / duration);
    this.history.push(fps);
    if (this.history.length > 30) this.history.shift();
    if (!this.open) return;
    const ms = value => (value / count).toFixed(1);
    const active = Object.keys(quality.effects).filter(name => quality.effects[name]);
    if (quality.level === 4) active.push("Light animation · 30 FPS limit");
    this.stats.textContent = `${fps} FPS · ${ms(duration)} ms · ${active.length ? "Reduced " + active.join(", ") : "Full"}`;
    const p95 = s.frames.sort((a,b) => a - b)[Math.ceil(count * .95) - 1];
    const effects = Object.entries(s.costs).filter(([, time]) => time > 0).sort((a,b) => b[1] - a[1])
      .map(([name, time]) => name + " " + ms(time));
    this.times.textContent = `Last ${this.history.length} samples · ${Math.min(...this.history)}–${Math.max(...this.history)} FPS
` +
      `Frame p95 ${p95.toFixed(1)} ms · Draw ${ms(s.total)} ms
` + effects.join(" · ") + " ms";
    const c = this.chart.getContext("2d");
    c.clearRect(0, 0, 600, 80);
    const peak = Math.max(60, ...this.history);
    c.fillStyle = "#a9dafa";
    this.history.forEach((rate, i) => c.fillRect((30 - this.history.length + i) * 20, 80, 16, -80 * rate / peak));
  }

  setOpen(open, index = null) {
    this.sample = null;
    this.times.textContent = "";
    this.minute = null;
    this.time.hidden = true;
    this.index = index;
    this.open = open;
    this.panel.hidden = !open;
    this.toggle.setAttribute("aria-expanded", String(open));
    this.tabs.forEach(button => button.setAttribute("aria-pressed", String(button.id === "debug" + this.category)));
    this.events.hidden = this.category !== "Events";
    this.extremes.hidden = this.preview.hidden = this.category !== "Extreme";
    document.getElementById("globeControls").hidden = this.category !== "Globe";
    for (const button of this.extremes.children)
      button.setAttribute("aria-pressed", String(button.textContent === this.extreme));
    this.picker.hidden = this.category === "Events" || this.category === "Globe";
    this.panel.scrollTop = 0;
    if (open && !this.picker.hidden) this.step(0);
    else this.refresh();
  }

  step(direction) {
    const extreme = this.category === "Extreme";
    const key = extreme ? this.extreme : this.category;
    const options = extreme ? EXTREME_STYLES[key] : this.styles[key];
    if (!this.open || !options) return;
    const i = ((this.selection[key] ?? 0) + direction + options.length) % options.length;
    this.selection[key] = i;
    const single = options.length === 1;
    document.getElementById("debugPrev").hidden = single;
    document.getElementById("debugNext").hidden = single;
    this.name.textContent = single ? options[i] : (i + 1) + "/" + options.length + " · " + (extreme ? options[i] : options[i][1]);
    this.refresh();
  }

  rotate(turns) {
    if (!this.active || !turns) return;
    this.minute = ((this.minute ?? this.scene().t) + turns * 1440 + 1440) % 1440;
    const two = n => String(Math.floor(n)).padStart(2, "0");
    this.time.textContent = two(this.minute / 60) + two(this.minute % 60);
    this.time.hidden = false;
    this.refresh();
  }

  scene() {
    const i = this.index ?? (this.category === "Clouds" ? 1 : 0);
    const extreme = this.category === "Extreme";
    const scene = extreme ? extremeScene(this.extreme, this.selection[this.extreme]) : exampleScene(i);
    scene.debug = true;
    if (this.minute != null) {
      // The preset time is the peak. Scrubbing takes over from the automatic loop.
      if (scene.kind === "blood" || scene.kind === "eclipse") {
        const solar = scene.kind === "eclipse";
        const delta = (this.minute - scene.t + 2160) % 1440 - 720;
        const phase = delta / (solar ? 90 : 150);
        if (Math.abs(phase) < 1)
          scene.shadow = shadowGeometry(solar, phase, solar ? .08 : .32, "total", 1);
        else scene.kind = "clear";
      }
      scene.t = this.minute;
      if (scene.kind === "meteors" && sunlightAt(scene.band, scene.t).day) scene.kind = "clear";
    }
    if (i === 1) scene.cloudStyle = this.styles.Clouds[this.selection.Clouds][0];
    return scene;
  }
}
