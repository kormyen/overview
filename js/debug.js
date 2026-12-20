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
    this.tabs = ["Events", "Extreme", "Clouds"].map(category => {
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
  }

  get active() { return this.open || this.index != null; }

  setOpen(open, index = null) {
    this.minute = null;
    this.time.hidden = true;
    this.index = index;
    this.open = open;
    this.panel.hidden = !open;
    this.toggle.setAttribute("aria-expanded", String(open));
    this.tabs.forEach(button => button.setAttribute("aria-pressed", String(button.id === "debug" + this.category)));
    this.events.hidden = this.category !== "Events";
    this.extremes.hidden = this.preview.hidden = this.category !== "Extreme";
    for (const button of this.extremes.children)
      button.setAttribute("aria-pressed", String(button.textContent === this.extreme));
    this.picker.hidden = !this.events.hidden;
    this.panel.scrollTop = 0;
    if (open && this.events.hidden) this.step(0);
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
