"use strict";

function DrawSky(shared) {
  const pi = Math.PI;
  let weather = new WeatherFade();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clouds = new CloudLayer();
  const ribbons = new WindRibbons();
  let previewKind, previewStart;
  const stars = new NightSky();
  this.hideWeather = () => {
    clouds.hide();
    if (weather.target) weather = new WeatherFade();
  };

  this.display = (c, x, y, clock, scene, series, degrees) => {
    const { band, t, kind, hours, layers, moonPhase } = scene;
    const preview = scene.example && (kind === "blood" || kind === "eclipse");
    const now = performance.now();
    if (previewKind !== (preview && kind)) {
      previewKind = preview && kind;
      previewStart = now;
    }
    const phase = reduced.matches ? 0 : Math.max(-1, Math.min(1, ((now - previewStart) % 12000 - 6000) / 5000));
    const shadow = preview ? shadowGeometry(kind === "eclipse", phase, kind === "blood" ? .32 : .08, "total", 1) : scene.shadow;
    const depth = shadow?.amount || 0;
    const hour = Math.floor(t / 60);
    const scale = shared.size.height / 500,
      width = (x * 2) / scale,
      height = (y * 2) / scale;
    const rotation = scene.example ? 0 : ((180 - degrees) * pi) / 180;
    const a = (minute) => (minute * pi) / 720 + pi / 2 + rotation;
    const rise = band.rise * 1440,
      set = band.set * 1440;
    const { day, distance: dist, edge } = sunlightAt(band, t);
    const nightLength = band.missing ? (day ? 0 : 1440) : (rise - set + 1440) % 1440;
    const light = skyEase((dist + 80) / 180),
      tw = Math.exp(-(((dist + 9) / 48) ** 2)),
      night = skyEase(-dist / 100),
      sunWeight = skyEase((dist + 12) / 24);
    const gain = Number(settings.glow.value) / 100,
      moonLight = 0.25 + 0.75 * Math.abs(Math.sin(pi * moonPhase));
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    function arc(r, start, end, color, w) {
      c.beginPath();
      c.arc(0, 0, r, start, end);
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
    function dot(x, y, r, col) {
      c.beginPath();
      c.arc(x, y, r, 0, 2 * pi);
      c.fillStyle = col;
      c.fill();
    }
    function glow(x, y, r, rgb, k) {
      if (k <= 0.001) return;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      // Gaussian falloff with a soft outer edge. Use fewer stops for tiny stars.
      const stops = r < 10 ? 5 : 24;
      for (let i = 0; i <= stops; i++) {
        const f = i / stops;
        const alpha = Math.min(1, k) * Math.exp(-7 * f * f) * skyEase((1 - f) * 4);
        g.addColorStop(f, "rgba(" + rgb + "," + alpha + ")");
      }
      dot(x, y, r, g);
    }

    function background() {
      let px = 165 * Math.cos(a(t)),
        py = 165 * Math.sin(a(t)),
        ex = 165 * Math.cos(a(edge)),
        ey = 165 * Math.sin(a(edge));
      c.fillStyle = "#2e3136";
      c.fillRect(-width / 2, -height / 2, width, height);
      function wash(rgb, k) {
        c.fillStyle = "rgba(" + rgb + "," + Math.min(1, k) + ")";
        c.fillRect(-width / 2, -height / 2, width, height);
      }
      wash("6,19,70", night + 0.62 * tw);
      wash("20,104,163", 0.81 * light);
      wash("76,38,137", 0.78 * tw);
      function sky(x, y, rgb, amount) {
        let g = c.createLinearGradient(-x, -y, x, y);
        g.addColorStop(0, "rgba(" + rgb + ",0)");
        g.addColorStop(0.55, "rgba(" + rgb + "," + amount * 0.24 + ")");
        g.addColorStop(1, "rgba(" + rgb + "," + amount + ")");
        c.fillStyle = g;
        c.fillRect(-width / 2, -height / 2, width, height);
      }
      sky(px, py, "26,175,192", 0.43 * light);
      sky(px, py, "32,67,162", 0.44 * night);
      sky(ex, ey, "235,53,92", 0.68 * tw);
      glow(ex, ey, 405, "232,75,88", tw * 0.76 * gain);
      glow(ex, ey, 206, "255,133,47", tw * 0.84 * gain);
      glow(px, py, 375, "255,180,63", 0.58 * light * gain);
      glow(px, py, 153, "255,188,78", 0.44 * light * gain);
      if (sunWeight < 1 && settings.moon.value) {
        glow(px, py, 370, "84,151,255", (1 - sunWeight) * gain * moonLight * (1 - depth) * (0.14 + 0.34 * night));
        glow(px, py, 109, "176,216,255", (1 - sunWeight) * gain * moonLight * (1 - depth) * (0.23 + 0.29 * night));
      }

      const [red, green, blue, alpha] = weather.tint;
      if (alpha) wash([red, green, blue], alpha);
      if (depth) {
        const solar = kind === "eclipse";
        const gradient = c.createRadialGradient(px, py, 0, px, py, Math.hypot(width, height) / 2 + 165);
        const colors = solar
          ? ["#ffe6bd", "#6f8db9", "#283563", "#090e2c", "#03051a"]
          : ["#ffac5e", "#da5034", "#8c1938", "#411335", "#130e32"];
        [0, .09, .28, .6, 1].forEach((stop, i) => gradient.addColorStop(stop, colors[i]));
        c.save();
        c.globalAlpha = .97 * Math.pow(depth, .68);
        c.fillStyle = gradient;
        c.fillRect(-width / 2, -height / 2, width, height);
        c.restore();
      }
      if (night > 0 && nightLength > 0) {
        stars.draw(
          c,
          scene.example ? "Pacific/Auckland" : clock.zone,
          scene.lat,
          scene.lon,
          width,
          height,
          a(band.missing ? 0 : set),
          (nightLength * pi) / 720,
          night,
          px,
          py,
          dot,
          glow
        );
      }
    }
    function wind() {
      const values = ribbons.update(scene.windHours || hours, performance.now(), reduced.matches || scene.example);
      for (let j = 0; j < 24; j++) {
        const { from: d, speed: v } = values[j] || {},
          u = a(j * 60),
          k = Math.max(0, Math.min(1, (v - 5) / 14)),
          alpha = 0.6 * k * k * (3 - 2 * k);
        if (!alpha || !Number.isFinite(d) || !(v > 0)) continue;
        c.save();
        c.translate(103 * Math.cos(u), 103 * Math.sin(u));
        c.rotate((d * pi) / 180);
        let l = 5 + v * 0.63,
          ink = "#bde7de",
          phase = j * 0.381;
        c.globalAlpha = alpha;
        let g = c.createLinearGradient(0, -l, 0, l);
        g.addColorStop(0, "rgba(151,212,207,0)");
        g.addColorStop(0.87, ink);
        g.addColorStop(1, ink);
        c.fillStyle = c.strokeStyle = g;
        {
          c.beginPath();
          for (let side of [1, -1])
            for (let n = 0; n <= 26; n++) {
              let f = side === 1 ? n / 26 : 1 - n / 26,
                x = 0.85 * Math.sin(f * 6 - phase * 4) * Math.sin(pi * f);
              c.lineTo(x + side * 0.8 * (0.28 + 1.52 * f), l * (2 * f - 1));
            }
          c.closePath();
          c.fill();
        }

        c.restore();
      }
    }
    function ticks() {
      const near = settings.nearby.value,
        events = settings.graduationRiseSetDisplay.value;
      for (let q = 0; q < 96; q++) {
        let h = Math.floor(q / 4),
          part = q % 4,
          d = Math.abs(q / 4 - t / 60);
        d = Math.min(d, 24 - d);
        let special = events && (h === Math.floor(rise / 60) || h === Math.ceil(set / 60) - 1);
        if (settings.graduationMinimal.value && part && h !== hour && !special) continue;
        if (!part && near && d > 2.55 && !special) continue;
        c.save();
        c.rotate(a(q * 15));
        c.globalAlpha = special ? 0.5 : part || !near ? 1 : Math.min(1, (2.9 - d) * 0.65);
        c.fillStyle =
          settings.graduationHighlight.value && q === Math.floor(t / 15)
            ? "#fff5db"
            : part
              ? "#e5e6ef"
              : settings.graduationSunlight.value && !sunlightAt(band, q * 15).day
                ? "#becce0"
                : "#f9fafb";
        c.shadowColor = "#152738";
        c.shadowBlur = 4;
        c.fillRect(179, -0.92, part ? 4.4 : q % 24 ? 9 : 13, 1.84);
        c.restore();
      }
    }
    function travelTrail(rate) {
      const strength = Math.abs(rate);
      const head = a(t);
      c.save();
      c.globalCompositeOperation = "lighter";
      c.lineCap = "round";
      // Overlap successively shorter arcs for a soft angular blur in either direction.
      for (let i = 1; i <= 24; i++) {
        const f = i / 24;
        const tail = head - rate * f * 4.6;
        for (const [width, alpha] of [[42, .006], [19, .012], [6, .023], [2, .03]]) {
          c.globalAlpha = alpha * strength * (1 - .7 * f);
          arc(165, Math.min(head, tail), Math.max(head, tail), "#55bcff", width * (.35 + .65 * f));
        }
      }
      c.globalAlpha = 1;
      glow(165 * Math.cos(head), 165 * Math.sin(head), 88, "61,167,255", strength * .85);
      c.restore();
    }
    function dial() {
      arc(165, 0, 2 * pi, "rgba(162,187,220,.16)", settings.earthOutline.value ? 2 : 1);
      let x0 = 165 * Math.cos(a(t)),
        y0 = 165 * Math.sin(a(t));
      c.lineCap = "round";
      if (!band.missing || day)
        for (const [stroke, blur, opacity] of [
          [8, 20, 0.12],
          [3, 7, 0.32],
          [1.25, 2, 1]
        ]) {
          c.save();
          c.shadowBlur = blur * c.getTransform().a;
          c.shadowColor = "#ffc45d";
          let g = c.createRadialGradient(x0, y0, 0, x0, y0, 296);
          for (let [s, v] of [
            [0, 1],
            [0.16, 0.88],
            [0.33, 0.57],
            [0.53, 0.21],
            [0.8, 0.04],
            [1, 0]
          ]) {
            let b = sunWeight * v;
            let op = opacity === 1 ? 0.16 + 0.84 * b : (0.066 + 0.934 * b) * opacity * gain;
            g.addColorStop(s, "rgba(255," + (175 + 47 * b) + "," + (90 + 68 * b) + "," + op + ")");
          }
          arc(
            165,
            band.full ? 0 : a(rise),
            band.full ? 2 * pi : a(rise + ((set - rise + 1440) % 1440)),
            g,
            stroke
          );
          c.restore();
        }
      if (!band.missing)
        for (let m of [rise, set]) {
          let x = 165 * Math.cos(a(m)),
            y = 165 * Math.sin(a(m));
          glow(x, y, 8, "255,166,82", 0.23);
          dot(x, y, 1.6, "#edbd81");
        }
      c.save();
      c.rotate(a(t));
      c.translate(165, 0);
      c.rotate(-a(t));
      if (shadow && kind === "blood") {
        drawMoon();
        c.rotate(-.42);
        glow(0, 0, 58, "255,131,52", depth * .72 * gain);
        c.save();
        // Clip Earth's curved shadow to the lunar disc.
        c.beginPath();
        c.arc(Math.sign(shadow.phase) * (37 - 20 * shadow.edge), 0, 27, 0, 2 * pi);
        c.clip();
        const copper = c.createRadialGradient(-4 + 6 * shadow.phase, 3, 0, 0, 0, 10);
        copper.addColorStop(0, "#530c22");
        copper.addColorStop(.68, "#94182a");
        copper.addColorStop(1, "#db4928");
        dot(0, 0, 10 + .7 * depth, "#ffe4a0");
        dot(0, 0, 10, copper);
        c.restore();
      } else if (shadow && kind === "eclipse") {
        const r = 7.4 + depth * 6;
        c.rotate(-.48);
        glow(0, 0, 90, "255,182,72", (1 - depth) * .48 * gain);
        glow(0, 0, 44, "255,220,158", .66 * gain);
        glow(0, 0, 23, "255,246,221", .84 * gain);
        dot(0, 0, r + .75 * depth, "#fff4d2");
        c.save();
        c.beginPath();
        c.arc(0, 0, r, 0, 2 * pi);
        c.clip();
        dot(shadow.x * r, shadow.y * r, r * shadow.ratio, "#0b1128");
        c.restore();
        if (shadow.kind === "total") {
          const flash = Math.exp(-(((Math.abs(shadow.x) - .055) / .05) ** 2));
          const side = shadow.phase < 0 ? r : -r;
          glow(side, 0, 19, "255,237,198", flash * gain);
          dot(side, 0, 2.4 * flash, "#fff");
        }
      } else {
        if (sunWeight > 0) {
          c.globalAlpha = sunWeight;
          const amber = skyEase(dist / 90),
            noon = skyEase((dist - 80) / 310);
          const halo = [255, 133 + 51 * amber + 40 * noon, 61 + 5 * amber + 94 * noon];
          glow(0, 0, 90, halo, 0.29 * gain);
          glow(0, 0, 46, halo, 0.49 * gain);
          glow(0, 0, 23, "255,225,156", 0.6 * gain);
          glow(0, 0, 14, "255,236,184", 0.64 * gain);
          dot(
            0,
            0,
            7.4,
            "rgb(255," + (206 + 35 * amber + 13 * noon) + "," + (134 + 54 * amber + 52 * noon) + ")"
          );
        }
        if (sunWeight < 1) {
          c.globalAlpha = 1 - sunWeight;
          if (settings.moon.value) drawMoon();
          else dot(0, 0, 4, "#e2edff");
        }
      }
      function drawMoon() {
        glow(0, 0, 54, "171,201,238", 0.65 * moonLight * gain * (1 - depth));
        let phase = moonPhase,
          q = Math.cos(2 * pi * phase);
        dot(0, 0, 10, "#47515c");
        c.save();
        if (phase > 0.5 !== Number(settings.latitude.value) > 0) c.scale(-1, 1);
        c.beginPath();
        c.arc(0, 0, 10, pi / 2, 1.5 * pi);
        for (let y = -10; y <= 10; y += 0.2) c.lineTo(-q * Math.sqrt(Math.max(0, 100 - y * y)), y);
        c.fillStyle = "#d2dfef";
        c.fill();
        c.restore();
      }

      c.restore();
    }
    const event = kind === "aurora" || kind === "meteors" ? kind : "";
    const { rain, fog, snow, storms, rainbows } = layers;
    const effects = [rain, fog, snow, storms, rainbows];
    const visible = event || effects.some((values) => values.length);
    const key = visible ? JSON.stringify([width, height, Math.round(rotation * 1000), effects, event]) : null;
    weather.update(
      key,
      () => (visible ? weatherCanvas(width, height, a, layers, kind, rotation) : null),
      weatherTint(scene),
      performance.now(),
      reduced.matches
    );
    background();
    clouds.update(x * 2, y * 2, layers, rotation);
    if (settings.tide.value && (series || scene.example)) drawSkyTide(c, a, clock, series, scene.example);
    if (settings.wind.value) wind();
    weather.draw(c, -width / 2, -height / 2, width, height);
    if (settings.timeOfDay.value) {
      if (settings.sunBands.value && !scene.example) {
        for (const b of scene.bands)
          if (!b.missing) arc(155, a(b.rise * 1440), a(b.set * 1440), "rgba(255,224,160,.12)", 2);
      }
      if (clock.trail && !scene.example) travelTrail(clock.trail);
      ticks();
      dial();
    }
    c.restore();
    return (preview && !reduced.matches) || weather.progress < 1 || (settings.wind.value && ribbons.active);
  };
}

function drawSkyTide(c, a, clock, series, example) {
  const pi = Math.PI;
  c.save();
  // Blend the opposite side of the dial over adjacent revolutions, as in DrawTide.
  const points = Array.from({ length: 241 }, (_, j) => {
    const f = j / 240,
      u = a((clock.currentDayPercentage + f) * 1440);
    if (example) return [u, 206 + 19 * Math.cos(2 * (u - 0.58)) + 4 * Math.cos(u - 1.1)];
    const t = +clock.currentDate + f * DAY_MS;
    const blend = (1 - Math.cos(Math.max(0, Math.min(1, 3 * f - 1)) * pi)) / 2;
    return [u, series.height(t) * (1 - blend) + series.height(t - DAY_MS) * blend];
  });
  const heights = points.map((p) => p[1]),
    min = Math.min(...heights),
    max = Math.max(...heights);
  const low = 185,
    high = 228;
  c.beginPath();
  for (const [u, h] of points) {
    const r = example ? h : low + ((high - low) * (h - min)) / (max - min || 1);
    c.lineTo(r * Math.cos(u), r * Math.sin(u));
  }
  c.closePath();
  function alpha(r) {
    let x = Math.max(0, Math.min(1, ((r - low) / (high - low) - 0.3) / 0.7));
    return x * x * (3 - 2 * x);
  }
  let sea = c.createRadialGradient(0, 0, 180, 0, 0, 240),
    edge = c.createRadialGradient(0, 0, 180, 0, 0, 240);
  for (let k = 0; k <= 120; k++) {
    let f = k / 120,
      v = alpha(180 + 60 * f);
    sea.addColorStop(f, "rgba(78,190,184," + 0.145 * f * v + ")");
    edge.addColorStop(f, "rgba(122,211,202," + 0.38 * v + ")");
  }

  if (!example && series.estimated(+clock.currentDate)) c.setLineDash([3, 6]);
  c.fillStyle = sea;
  c.fill();
  c.strokeStyle = edge;
  c.lineWidth = 1.1;
  c.stroke();
  c.restore();
}

class WindRibbons {
  slots = [];

  update(hours, now, instant) {
    this.active = false;
    return hours.map((row, i) => {
      const speed = row?.from == null ? 0 : row.speed || 0;
      const from = row?.from ?? 0;
      let slot = this.slots[i];
      if (!slot || instant) {
        this.slots[i] = { speed, from, value: { speed, from }, start: -Infinity };
        return this.slots[i].value;
      }
      if (slot.speed !== speed || slot.from !== from) {
        const old = slot.value;
        const angle = old.speed ? old.from : from;
        const turn = speed ? ((from - angle + 540) % 360) - 180 : 0;
        slot = this.slots[i] = { speed, from, old, angle, turn, start: now };
      }
      const f = Math.min(1, (now - slot.start) / 420);
      if (f === 1) return slot.value = { speed, from };
      this.active = true;
      const blend = f * f * (3 - 2 * f);
      return slot.value = {
        from: (slot.angle + slot.turn * blend + 360) % 360,
        speed: slot.old.speed + (speed - slot.old.speed) * blend
      };
    });
  }
}
