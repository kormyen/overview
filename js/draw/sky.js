"use strict";

function DrawSky(shared) {
  const pi = Math.PI;
  let weatherKey, weatherImage;

  this.display = (c, x, y, clock, scene, series, degrees) => {
    const { band, t, kind, hours, layers, moonPhase } = scene;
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
    const light = Math.min(1, Math.max(0, (dist + 55) / 140)),
      tw = Math.exp(-(((dist + 9) / 48) ** 2)),
      night = Math.max(0, Math.min(1, -dist / 80));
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
      let g = c.createRadialGradient(x, y, 0, x, y, r);
      for (let [s, v] of [
        [0, 1],
        [0.2, 0.65],
        [0.5, 0.18],
        [1, 0]
      ])
        g.addColorStop(s, "rgba(" + rgb + "," + v * k + ")");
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
      if (dist < 0 && kind !== "blood" && settings.moon.value) {
        glow(px, py, 370, "84,151,255", gain * moonLight * (0.14 + 0.34 * night));
        glow(px, py, 109, "176,216,255", gain * moonLight * (0.23 + 0.29 * night));
      }

      const tint = {
        cloud: ["46,65,95", 0.28],
        fog: ["109,130,152", 0.56],
        rain: ["20,51,82", 0.52],
        storm: ["24,15,65", 0.77],
        snow: ["87,116,148", 0.57],
        rainbow: ["16,54,93", 0.35],
        eclipse: ["8,14,40", 0.89]
      }[kind];
      if (tint) wash(...tint);
      if (night > 0 && nightLength > 0) {
        c.save();
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(
          0,
          0,
          Math.hypot(width, height),
          a(band.missing ? 0 : set),
          a((band.missing ? 0 : set) + nightLength)
        );
        c.closePath();
        c.clip();
        let state = 572;
        function star() {
          state = (state * 16807) % 2147483647;
          return state / 2147483647;
        }
        c.save();
        c.globalCompositeOperation = "lighter";
        for (let n = 0; n < Math.min(7500, (1950 * width * height) / 250000); n++) {
          let x = (star() - 0.5) * width,
            y = (star() - 0.5) * height,
            r = Math.hypot(x, y),
            v = star() ** 5;
          let pos =
              (((Math.atan2(y, x) - rotation) * 720) / pi - 360 - (band.missing ? 0 : set) + 7200) % 1440,
            span = nightLength;
          let depth = Math.max(0, Math.sin(pi * Math.min(1, pos / span))),
            edge = Math.min(1, Math.max(0, (r - 112) / 120));
          let opacity =
            Math.sqrt(night) *
            depth ** 0.82 *
            (0.05 + 0.95 * edge ** 1.6) *
            (0.35 + v * 0.6) *
            (1 - 0.68 * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / 4400));
          c.globalAlpha = opacity;
          dot(x, y, 0.48 + v * 0.93, star() > 0.84 ? "#ffdeb0" : "#cee2ff");
          if (v > 0.82) glow(x, y, 6, "123,188,255", 0.42);
        }
        c.restore();
        c.restore();
      }
    }
    function wind() {
      for (let ix = 1; ix <= 24; ix++) {
        let j = (hour + ix) % 24,
          { from: d, speed: v } = hours[j] || {},
          u = a(j * 60),
          on = j === hour,
          k = Math.max(0, Math.min(1, (v - 5) / 14)),
          alpha = on ? 0.8 : 0.6 * k * k * (3 - 2 * k);
        if (!alpha || !Number.isFinite(d) || !(v > 0)) continue;
        c.save();
        c.translate(103 * Math.cos(u), 103 * Math.sin(u));
        c.rotate((d * pi) / 180);
        let l = 5 + v * 0.63,
          ink = on ? "#ffdc93" : "#bde7de",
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
            let b = day ? v : 0;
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
      if (!day && !settings.moon.value) {
        dot(0, 0, 4, "#e2edff");
      } else if (kind === "blood") {
        glow(0, 0, 42, "246,97,48", 0.46);
        dot(0, 0, 10, "#ea8257");
      } else if (kind === "eclipse") {
        glow(0, 0, 57, "255,226,182", 0.7);
        glow(0, 0, 25, "255,242,219", 0.93);
        dot(0, 0, 14, "#ffefc5");
        dot(-0.7, 0.4, 12.7, "#121a2d");
        glow(10, -9, 13, "255,233,180", 0.95);
        dot(10, -9, 2.7, "#fff");
      } else if (day) {
        let rgb = dist < 30 ? "255,133,61" : dist > 300 ? "255,224,160" : "255,184,66";
        glow(0, 0, 54, rgb, 0.45 * gain);
        glow(0, 0, 29, rgb, 0.82);
        glow(0, 0, 16, "255,225,156", 0.98);
        c.shadowColor = "#ffe3a1";
        c.shadowBlur = 9;
        glow(0, 0, 10, "255,229,169", 0.95);
        dot(0, 0, 7.4, dist > 300 ? "#fffef0" : dist < 20 ? "#ffce86" : "#fff1bc");
      } else {
        glow(0, 0, 54, "171,201,238", 0.65 * moonLight * gain);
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
    background();
    if (settings.tide.value && (series || scene.example)) drawSkyTide(c, a, clock, series, scene.example);
    if (settings.wind.value) wind();
    if (
      layers &&
      (Object.values(layers).some((arr) => arr.length) || kind === "aurora" || kind === "meteors")
    ) {
      const key = JSON.stringify([width, height, Math.round(rotation * 1000), layers, kind]);
      if (key !== weatherKey) {
        weatherImage = weatherCanvas(width, height, a, layers, kind, rotation);
        weatherKey = key;
      }
      c.drawImage(weatherImage, -width / 2, -height / 2, width, height);
    }
    if (settings.timeOfDay.value) {
      if (settings.sunBands.value && !scene.example) {
        for (const b of scene.bands)
          if (!b.missing) arc(155, a(b.rise * 1440), a(b.set * 1440), "rgba(255,224,160,.12)", 2);
      }
      ticks();
      dial();
    }
    c.restore();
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
