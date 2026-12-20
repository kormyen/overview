"use strict";

function sunlightPeak(band, hours) {
  const span = ((band.set - band.rise) * 1440 + 1440) % 1440;
  let minute = band.missing ? 720 : (band.rise * 1440 + span / 2) % 1440;
  let peak = 0;
  // Each UV value covers the preceding hour. Use the centre of that interval.
  hours?.forEach((row, h) => {
    if (!(row?.uv > peak)) return;
    const centre = (h * 60 + (row.localMinute ?? 0) + 1410) % 1440;
    if (!sunlightAt(band, centre).day) return;
    minute = centre;
    peak = row.uv;
  });
  return minute;
}

// Centre the colour change on the local UV peak. Keep weak winter days softer.
function daylightTint(uv, peak, distance, nightLength) {
  if (distance <= 0) return 0;
  const strength = uv == null
    ? Math.sin(Math.PI * distance / Math.max(1, 1440 - nightLength)) ** 2
    : uv / (.75 * (peak ?? 9) + 2.25);
  return skyEase(distance / 90) * (skyEase(strength) - .32);
}

// Sunrise and sunset marks follow the hour fade, with a 50% minimum.
function skyTickOpacity(distance, riseSet, quarter, nearby) {
  if (!riseSet && (quarter || !nearby)) return 1;
  return Math.max(riseSet ? .5 : 0, Math.min(1, (2.9 - distance) * .65));
}

function skyTickColor(q, minute, band) {
  if (q === Math.floor(minute / 15)) return "#fff5db";
  if (q % 4) return "#e5e6ef";
  // Both ends of the selected hour stay bright across sunset and midnight.
  const hour = Math.floor(minute / 60);
  if (q / 4 === hour || q / 4 === (hour + 1) % 24) return "#f9fafb";
  return sunlightAt(band, q * 15).day ? "#f9fafb" : "#becce0";
}

function DrawSky(shared) {
  const pi = Math.PI;
  let weather = new WeatherFade();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clouds = new CloudLayer();
  const ribbons = new WindRibbons();
  const meteors = new MeteorShower();
  const folds = new Map();
  let previewKind, previewStart, spin;
  const stars = new NightSky();
  this.hideWeather = () => {
    clouds.hide();
    if (weather.target) weather = new WeatherFade();
  };

  this.display = (c, x, y, clock, scene, series, degrees) => {
    const { band, t, kind, hours, layers, moonPhase } = scene;
    const preview = scene.example && !scene.shadow && (kind === "blood" || kind === "eclipse");
    const now = performance.now();
    const moving = settings.constantAnimation.value && !reduced.matches;
    const seconds = moving ? now / 1000 : 0;
    // Modulate only the light. Keep forecast geometry and celestial positions fixed.
    const glisten = 1 + .13 * Math.sin(seconds * 1.16) + .075 * Math.sin(seconds * 2.63);
    const lunarGlow = 1 + .1 * Math.sin(seconds * .71);

    if (previewKind !== (preview && kind)) {
      previewKind = preview && kind;
      previewStart = now;
    }
    const phase = !moving ? 0 : Math.max(-1, Math.min(1, ((now - previewStart) % 12000 - 6000) / 5000));
    const shadow = preview ? shadowGeometry(kind === "eclipse", phase, kind === "blood" ? .32 : .08, "total", 1) : scene.shadow;
    const depth = shadow?.amount || 0;
    const blackout = this.blackout = settings.timeOfDay.value ? shadow?.blackout || 0 : 0;
    // Fade the broad daylight bloom early. At totality only the rim emits light.
    const sunBloom = kind === "eclipse" ? (1 - depth) ** 4 : 1;
    const hour = Math.floor(t / 60);
    const scale = shared.size.height / SKY_SIZE,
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
    const uv = scene.example
      ? 9 * Math.sin(pi * Math.max(0, Math.min(1, (t - rise) / (set - rise)))) ** 2
      : scene.uv;
    const showUV = settings.uv.value && settings.timeOfDay.value && day && uv != null && kind !== "eclipse";
    const gain = Number(settings.glow.value) / 100;
    // Use the same illuminated fraction as the disc on both halves of the cycle.
    const phaseCos = Math.cos(2 * pi * moonPhase);
    const illuminated = (1 - phaseCos) / 2;
    const moonLight = (.035 + .965 * illuminated) * lunarGlow;
    const uvGlow = showUV ? skyEase(uv / 10) * gain / 1.5 : 0;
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
    function dot(x, y, r, col, target = c) {
      target.beginPath();
      target.arc(x, y, r, 0, 2 * pi);
      target.fillStyle = col;
      target.fill();
    }
    function glow(x, y, r, rgb, k, target = c) {
      if (k <= 0.001) return;
      const g = target.createRadialGradient(x, y, 0, x, y, r);
      // Gaussian falloff with a soft outer edge. Use fewer stops for tiny stars.
      const stops = r < 10 ? 5 : 24;
      for (let i = 0; i <= stops; i++) {
        const f = i / stops;
        const alpha = Math.min(1, k) * Math.exp(-7 * f * f) * skyEase((1 - f) * 4);
        g.addColorStop(f, "rgba(" + rgb + "," + alpha + ")");
      }
      dot(x, y, r, g, target);
    }

    function background() {
      let px = SKY_TRACK_RADIUS * Math.cos(a(t)),
        py = SKY_TRACK_RADIUS * Math.sin(a(t)),
        ex = SKY_TRACK_RADIUS * Math.cos(a(edge)),
        ey = SKY_TRACK_RADIUS * Math.sin(a(edge));
      c.fillStyle = "#2e3136";
      c.fillRect(-width / 2, -height / 2, width, height);
      function wash(rgb, k) {
        c.fillStyle = "rgba(" + rgb + "," + Math.min(1, k) + ")";
        c.fillRect(-width / 2, -height / 2, width, height);
      }
      // Keep a faint navy floor at new moon. Totality has its own blackout.
      const darkness = night * (1 - illuminated);
      wash([6 - 4 * darkness, 19 - 16 * darkness, 70 - 62 * darkness], night + 0.62 * tw);
      const dayTint = daylightTint(uv, scene.daily?.uv, dist, nightLength);
      wash([20 + 38 * dayTint, 104 + 31 * dayTint, 163 + 28 * dayTint], 0.81 * light);
      wash("76,38,137", 0.78 * tw);
      function sky(x, y, rgb, amount) {
        let g = c.createLinearGradient(-x, -y, x, y);
        g.addColorStop(0, "rgba(" + rgb + ",0)");
        g.addColorStop(0.55, "rgba(" + rgb + "," + amount * 0.24 + ")");
        g.addColorStop(1, "rgba(" + rgb + "," + amount + ")");
        c.fillStyle = g;
        c.fillRect(-width / 2, -height / 2, width, height);
      }
      sky(px, py, [26 + 46 * dayTint, 175 + 17 * dayTint, 192 + 31 * dayTint], 0.43 * light);
      sky(px, py, "32,67,162", 0.44 * night * (1 - .94 * darkness));
      sky(ex, ey, "235,53,92", 0.68 * tw);
      glow(ex, ey, 405, "232,75,88", tw * 0.76 * gain);
      glow(ex, ey, 206, "255,146,87", tw * 0.77 * gain);
      // Screen the broad gold halo over the blue sky to keep the edges luminous.
      c.save();
      c.globalCompositeOperation = "screen";
      glow(px, py, 365, "255,162,82", 0.32 * light * gain * sunBloom * glisten);
      glow(px, py, 168, "255,175,66", 0.43 * light * gain * sunBloom * glisten);
      c.restore();
      if (uvGlow) {
        glow(px * 1.43, py * 1.43, 188, "157,95,255", .32 * uvGlow);
        glow(px * 1.33, py * 1.33, 129, "255,104,113", .32 * uvGlow);
        glow(px * 1.17, py * 1.17, 81, "255,147,54", .44 * uvGlow);
      }
      if (sunWeight < 1) {
        glow(px, py, 370, "84,151,255", (1 - sunWeight) * gain * moonLight * (1 - depth) * (0.14 + 0.34 * night));
        glow(px, py, 109, "176,216,255", (1 - sunWeight) * gain * moonLight * (1 - depth) * (0.23 + 0.29 * night));
      }

      const [red, green, blue, alpha, storm] = scene.extreme && !scene.extreme.window ? scene.extreme.tint : weather.tint;
      if (alpha) wash([red, green, blue], alpha);
      if (storm) {
        // Place the colour behind the storm, fading back to the sky across the dial.
        const reach = Math.min(width / Math.abs(Math.cos(a(t))), height / Math.abs(Math.sin(a(t)))) / 2;
        const x = px * reach / SKY_TRACK_RADIUS, y = py * reach / SKY_TRACK_RADIUS;
        sky(x, y, "69,35,148", storm * .68);
        glow(x, y, Math.min(width, height) * .93, "133,58,239", storm * .64);
      }
      if (depth) {
        const solar = kind === "eclipse";
        const gradient = c.createRadialGradient(px, py, 0, px, py, Math.hypot(width, height) / 2 + SKY_TRACK_RADIUS);
        const colors = solar
          ? ["#060711", "#090a18", "#11132c", "#090b1c", "#020308"]
          : ["#ffac5e", "#da5034", "#8c1938", "#411335", "#130e32"];
        [0, .09, .28, .6, 1].forEach((stop, i) => gradient.addColorStop(stop, colors[i]));
        c.save();
        c.globalAlpha = solar ? Math.pow(depth, .55) : .97 * Math.pow(depth, .68);
        c.fillStyle = gradient;
        c.fillRect(-width / 2, -height / 2, width, height);
        c.restore();
      }
      if (kind === "meteors") {
        wash("2,4,25", .73);
        glow(-Math.sin(rotation) * width * .26, Math.cos(rotation) * height * .26, 535, "99,53,184", .48);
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
          glow,
          moving ? seconds : null
        );
      }
    }
    function wind() {
      const values = ribbons.update(scene.windHours || hours, now, reduced.matches || scene.example,
        clock.jumping || clock.fastTravel);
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
          phase = j * .381 + seconds * (.24 + .45 * k);
        c.globalAlpha = alpha;
        let g = c.createLinearGradient(0, -l, 0, l);
        g.addColorStop(0, "rgba(151,212,207,0)");
        if (moving) {
          const flow = (seconds * (.26 + .45 * k) + j * .37) % 1;
          const highlight = Math.sin(pi * flow) ** 2;
          g.addColorStop(.87 * flow, `rgba(224,255,249,${flow + .26 * highlight})`);
        }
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
      const minimal = settings.minimalMarks.value;
      for (let q = 0; q < 96; q++) {
        let h = Math.floor(q / 4),
          part = q % 4,
          d = Math.abs(q / 4 - t / 60);
        d = Math.min(d, 24 - d);
        const special = !band.missing && (h === Math.floor(rise / 60) || h === Math.ceil(set / 60) - 1);
        if (!visibleHourMark(q, hour, d, special, minimal)) continue;
        c.save();
        c.rotate(a(q * 15));
        c.globalAlpha = skyTickOpacity(d, special, part, minimal);
        c.fillStyle = skyTickColor(q, t, band);
        shared.applyGraduationShadow(c);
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
          arc(SKY_TRACK_RADIUS, Math.min(head, tail), Math.max(head, tail), "#55bcff", width * (.35 + .65 * f));
        }
      }
      c.globalAlpha = 1;
      glow(SKY_TRACK_RADIUS * Math.cos(head), SKY_TRACK_RADIUS * Math.sin(head), 88, "61,167,255", strength * .85);
      c.restore();
    }
    function dial() {
      const peak = a(sunlightPeak(band, settings.uv.value && !scene.example ? hours : null));
      const x0 = SKY_TRACK_RADIUS * Math.cos(peak), y0 = SKY_TRACK_RADIUS * Math.sin(peak);
      c.lineCap = "round";
      if (!band.missing || day)
        for (const [stroke, blur, opacity, color] of [
          [20, 29, .48, "#ffab40"],
          [8, 12, .69, "#ffc04c"],
          [3, 5, .68, "#ffdf88"],
          [1.25, 0, 1]
        ]) {
          const light = sunWeight * sunBloom;
          if (blur && !(light * gain)) continue;
          c.save();
          if (blur) {
            // Draw the source outside the canvas so only its soft shadow is visible.
            const scale = c.getTransform().a;
            const offset = width + 400;
            c.translate(-offset, 0);
            c.shadowOffsetX = offset * scale;
            c.shadowBlur = blur * scale;
            c.shadowColor = color;
            c.globalCompositeOperation = "screen";
          }
          const g = c.createRadialGradient(x0, y0, 0, x0, y0, 296);
          for (const [s, v] of [[0, 1], [.16, .88], [.33, .57], [.53, .21], [.8, .04], [1, 0]]) {
            const b = light * v;
            const alpha = blur ? Math.min(1, opacity * gain * b * v * glisten) : .16 + .84 * b;
            g.addColorStop(s, `rgba(255,${175 + 72 * b},${90 + 122 * b},${alpha})`);
          }
          arc(SKY_TRACK_RADIUS, band.full ? 0 : a(rise),
            band.full ? 2 * pi : a(rise + ((set - rise + 1440) % 1440)), g, stroke);
          c.restore();
        }
      if (!band.missing)
        for (let m of [rise, set]) {
          let x = SKY_TRACK_RADIUS * Math.cos(a(m)),
            y = SKY_TRACK_RADIUS * Math.sin(a(m));
          glow(x, y, 8, "255,166,82", 0.23);
          dot(x, y, 1.6, "#edbd81");
        }
      // Dim the dial by up to half, keeping the eclipse ring at full brightness.
      if (blackout) {
        c.fillStyle = "rgba(0,0,0," + .5 * blackout + ")";
        c.fillRect(-width / 2, -height / 2, width, height);
      }
      c.save();
      c.rotate(a(t));
      c.translate(SKY_TRACK_RADIUS, 0);
      c.rotate(-a(t));
      if (shadow && kind === "blood") {
        drawMoon();
        c.rotate(-.42);
        glow(0, 0, 58, "255,131,52", depth * .72 * gain * lunarGlow);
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
        glow(0, 0, 90, "255,182,72", sunBloom * .48 * gain);
        glow(0, 0, 44, "255,220,158", sunBloom * .66 * gain);
        glow(0, 0, 23, "255,246,221", sunBloom * .84 * gain);
        // Paint the hot edge behind the occulting disc to keep its centre black.
        const corona = c.createRadialGradient(0, 0, r, 0, 0, r + 26);
        corona.addColorStop(0, "#ffed76");
        corona.addColorStop(.085, "#ff9b2bea");
        corona.addColorStop(.21, "#ff45159c");
        corona.addColorStop(.46, "#ef1b153c");
        corona.addColorStop(1, "#c80b1600");
        c.globalAlpha = depth * Math.min(1, gain * .75 * glisten);
        dot(0, 0, r + 26, corona);
        for (const [angle, size] of [[.26, 10], [1.92, 15], [2.36, 8], [4.71, 12]]) {
          const x = (r + 1) * Math.cos(angle), y = (r + 1) * Math.sin(angle);
          glow(x, y, size * glisten, "255,55,8", .88);
          glow(x, y, size * .48, "255,213,66", .94);
        }
        c.globalAlpha = 1;
        dot(0, 0, r + 1.25 * depth, "#ffb633");
        dot(0, 0, r + .72 * depth, "#fff8af");
        c.save();
        c.beginPath();
        c.arc(0, 0, r, 0, 2 * pi);
        c.clip();
        dot(shadow.x * r, shadow.y * r, r * shadow.ratio, "#000");
        c.restore();
        if (shadow.kind === "total") {
          const flash = Math.exp(-(((Math.abs(shadow.x) - .055) / .05) ** 2));
          const side = shadow.phase < 0 ? r : -r;
          glow(side, 0, 16, "255,112,22", flash * gain * .63);
          glow(side, 0, 7, "255,236,142", flash * gain);
          dot(side, 0, 1.25 * flash, "#fff");
        }
      } else {
        if (sunWeight > 0) {
          c.globalAlpha = sunWeight;
          const amber = skyEase(dist / 90),
            noon = skyEase((dist - 80) / 310);
          const halo = [255, 143 + 43 * amber + 32 * noon, 73 + 17 * amber + 58 * noon];
          glow(0, 0, 90, halo, .29 * gain * glisten);
          glow(0, 0, 46, halo, .49 * gain * glisten);
          glow(0, 0, 23, "255,233,196", .6 * gain * glisten);
          glow(0, 0, 14, "255,247,224", 0.64 * gain);
          dot(
            0,
            0,
            7.4,
            "rgb(255," + (225 + 24 * amber + 6 * noon) + "," + (181 + 47 * amber + 22 * noon) + ")"
          );
        }
        if (sunWeight < 1) {
          c.globalAlpha = 1 - sunWeight;
          drawMoon();
        }
      }
      function drawMoon() {
        glow(0, 0, 54, "171,201,238", 0.65 * moonLight * gain * (1 - depth));
        // Restore the usual shadow colour by 10% illumination on either crescent.
        const shade = skyEase(illuminated / .1);
        dot(0, 0, 10, `rgb(${71 * shade},${81 * shade},${92 * shade})`);
        if (!illuminated) return;
        c.save();
        if (moonPhase > 0.5 !== Number(settings.latitude.value) > 0) c.scale(-1, 1);
        c.beginPath();
        c.arc(0, 0, 10, pi / 2, 1.5 * pi);
        for (let y = -10; y <= 10; y += 0.2) c.lineTo(-phaseCos * Math.sqrt(Math.max(0, 100 - y * y)), y);
        c.fillStyle = "#d2dfef";
        c.fill();
        c.restore();
      }

      c.restore();
    }
    const event = kind === "aurora" || kind === "meteors" ? kind : "";
    const { rain, fog, snow, storms, rainbows } = layers;
    const auroraNight = event === "aurora" ? [band.missing ? 0 : set, nightLength] : null;
    const effects = [rain, fog, snow, storms, auroraNight];
    const visible = event || effects.some((values) => values?.length);
    const key = visible ? JSON.stringify([width, height, Math.round(rotation * 1000), effects, event, moving]) : null;
    weather.update(
      key,
      () => (visible ? weatherCanvas(width, height, a, layers, kind, rotation, moving, auroraNight) : null),
      weatherTint(scene),
      now,
      reduced.matches || !!scene.debug
    );
    background();
    const sunlight = cloudLight(dist, sunBloom * (1 - (weather.tint[4] || 0)));
    sunlight.uvGlow = uvGlow;
    sunlight.rain = rain;
    clouds.update(x * 2, y * 2, scene.cloudLayers || layers, rotation, scene.cloudStyle,
      scene.debug, a(t), sunlight, reduced.matches, scene.cloudStart, scene.cloudFraction, moving,
      Math.abs(clock.spinBlur) > .2 || clock.fastTravel, clock.travelRate);
    clouds.draw(c, width, height);
    if (scene.extreme) drawExtreme(c, scene.extreme, width, height, seconds, glow, dot);
    if (blackout) {
      c.fillStyle = "rgba(0,0,0," + blackout + ")";
      c.fillRect(-width / 2, -height / 2, width, height);
    }
    const tide = settings.tide.value && !!(series || scene.example);
    const waves = settings.waves.value && scene.waves?.some(row => row?.height != null) ? scene.waves : null;
    if (tide || waves) {
      const waterGlow = gain * (1 - depth) * (1 + .16 * Math.sin(seconds * .93));
      drawSkyTide(c, a, clock, tide ? series : null, tide && scene.example, waves,
        waterGlow, settings.tide.value, settings.tideMarks.value, moving ? seconds : null, scene.marineRows);
    }
    if (settings.wind.value) wind();
    weather.image?.paintFrame?.(seconds);
    weather.draw(c, -width / 2, -height / 2, width, height, 1 - blackout);
    for (const fold of folds.values()) fold.target = 0;
    rainbows.forEach((minute, i) => {
      const strength = scene.rainbowStrength?.[i] ?? rainbowOpacity(t - minute);
      if (!strength) return;
      if (!folds.has(minute)) folds.set(minute, new RainbowFold());
      const fold = folds.get(minute);
      // Keep the faint advance forecast fully spread until the event passes.
      fold.target = t <= minute ? 1 : strength;
      fold.brightness = strength / fold.target;
    });
    for (const [minute, fold] of folds) {
      const opening = fold.update(fold.target, now, moving);
      if (!opening && !fold.target) {
        folds.delete(minute);
        continue;
      }
      drawRainbow(c, width, height, a(minute), fold.brightness * opening * (1 - blackout),
        moving ? seconds : null, glow, dot, opening);
    }
    const flights = meteors.update(now, kind === "meteors", reduced.matches, moving);
    if (flights.length && !blackout) meteors.draw(c, flights, width, height, rotation, glow, dot);
    this.marker = null;
    if (settings.timeOfDay.value) {
      // End the drag guide at the visible rim, including in rotated previews.
      const radius = shadow && kind === "eclipse" ? 7.4 + depth * 6 : sunWeight < 1 ? 10 : 7.4;
      this.marker = {angle: a(t), distance: (SKY_TRACK_RADIUS - radius) * scale};
      if (!scene.example && (clock.spinBlur || clock.trail)) travelTrail(clock.spinBlur || clock.trail);
      ticks();
      dial();
    }
    if (clock.spinBlur) {
      spin ??= new DialBlur();
      spin.draw(c, clock.spinBlur);
    }
    c.restore();
    return moving || meteors.active || clouds.active || weather.progress < 1 || (settings.wind.value && ribbons.active);
  };
}

// Each pass doubles the number of angular samples. Work on a bounded
// square around the dial so phone pixel density does not multiply the cost.
function DialBlur() {
  const size = 480, half = size / 2;
  function buffer() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.translate(half, half);
    return ctx;
  }
  const source = buffer(), scratch = buffer();
  const mask = source.createRadialGradient(0, 0, 0, 0, 0, half);
  mask.addColorStop(0, "#fff");
  mask.addColorStop(.85, "#fff");
  mask.addColorStop(1, "#fff0");
  this.draw = (c, rate) => {
    const strength = Math.abs(rate);
    if (strength < .01) return;
    const {a, e, f} = c.getTransform();
    const radius = SKY_SIZE / 2, pixels = radius * a;
    source.drawImage(c.canvas, e - pixels, f - pixels, pixels * 2, pixels * 2,
      -half, -half, size, size);
    let src = source, dst = scratch;
    // Sample behind the direction of travel. Downweight the distant tail.
    const sweep = -rate * 1.58;
    for (let step = 1; step < 256; step *= 2) {
      dst.drawImage(src.canvas, -half, -half);
      dst.save();
      dst.rotate(sweep * step / 256);
      dst.globalAlpha = .5 / (1 + step / 180);
      dst.drawImage(src.canvas, -half, -half);
      dst.restore();
      [src, dst] = [dst, src];
    }
    src.save();
    src.globalCompositeOperation = "destination-in";
    src.fillStyle = mask;
    src.fillRect(-half, -half, size, size);
    src.restore();
    c.save();
    c.globalAlpha = .98 * (1 - (1 - strength) ** 3);
    c.drawImage(src.canvas, -radius, -radius, radius * 2, radius * 2);
    c.restore();
  };
}

// Interpolate between hourly heights without drawing across a missing hour.
function waveHeightAt(hours, h, field = "height", wrap = true) {
  const i = Math.floor(h), f = h - i;
  const at = n => hours[wrap ? (n + 24) % 24 : n]?.[field];
  const a = at(i), b = at(i + 1);
  if (a == null || !f) return a ?? null;
  if (b == null) return null;
  const slope = (l, r) => l * r > 0 ? 2 * l * r / (l + r) : 0;
  const left = slope(a - (at(i - 1) ?? a), b - a);
  const right = slope(b - a, (at(i + 2) ?? b) - b);
  return a + (b - a) * skyEase(f) + f * (1 - f) * ((1 - f) * left - f * right);
}

function marineAt(rows, time, field) {
  return waveHeightAt(rows, (time - rows[0].time) / HOUR_MS, field, false);
}

// Spread the join across 30 degrees behind the marker. Keep the reading at the marker exact.
function rollingHeight(at, time, fraction) {
  const ahead = fraction * DAY_MS;
  const age = (DAY_MS - ahead) / HOUR_MS;
  if (age >= WAVE_BLEND_HOURS) return at(time + ahead);
  const recent = at(time + ahead - DAY_MS);
  if (age <= 0) return recent;
  const next = at(time + ahead);
  if (recent == null || next == null) return recent ?? next;
  return recent + (next - recent) * skyEase(age / WAVE_BLEND_HOURS);
}

function drawSkyTide(c, a, clock, series, example, waves, glow = 0, showLevel = true, showMarks = false, seconds = null, rows = null) {
  const pi = Math.PI;
  const origin = example ? 0 : clock.currentDayPercentage;
  const marine = showLevel && !series && !example && waves?.some(row => row?.seaLevel != null);
  const tide = !!(series || example || marine);
  c.save();
  const seaAt = series ? time => series.height(time) : time => marineAt(rows, time, "seaLevel");
  const waveAt = time => marineAt(rows, time, "height");
  const points = tide ? Array.from({ length: 241 }, (_, j) => {
    const f = j / 240, u = a((origin + f) * 1440);
    if (example) return [u, 1.4 * Math.cos(2 * (u - 0.58)) + .3 * Math.cos(u - 1.1)];
    if (marine && !rows?.length) return [u, waveHeightAt(waves, (origin + f) * 24, "seaLevel")];
    return [u, rollingHeight(seaAt, +clock.currentDate, f)];
  }) : [];
  const heights = points.map((p) => p[1]),
    min = Math.min(...heights.filter(Number.isFinite)),
    max = Math.max(...heights.filter(Number.isFinite));
  // Use the same tide samples for the contour and its opacity.
  const start = a(origin * 1440);
  // Both feeds use metres but their reference levels differ. Count from
  // the lowest level on this dial, independent of the wave height scale.
  const rise = max - min;
  const hasTide = rise > .01;
  const radialSpan = 40;
  const waveLimit = radialSpan * .1;
  const spacing = radialSpan / Math.max(1, rise);
  const rings = Array.from({length: showMarks && hasTide ? Math.min(20, Math.ceil(rise)) : 0},
    () => c.createConicGradient(start, 0, 0));
  const edge = c.createConicGradient(start, 0, 0);
  const fading = waves?.some(row => row?.opacity != null);
  const fadeCoverage = !series && !example && waves && (fading ||
    waves.some(row => !Number.isFinite(marine ? row?.seaLevel : row?.height)));
  function coverage(hour) {
    const row = waves[(hour + 24) % 24];
    return Number.isFinite(marine ? row?.seaLevel : row?.height) ? row.opacity ?? 1 : 0;
  }
  function coverageAt(hour) {
    return Math.min(coverage(hour - 1), coverage(hour), coverage(hour + 1));
  }
  const steps = 240;
  for (let i = 0; (tide || fadeCoverage) && i <= steps; i++) {
    const f = i / steps;
    const h = heights[i];
    const hasRange = Number.isFinite(h) && max - min > .01;
    const level = hasRange ? (h - min) / (max - min) : .5;
    const alpha = skyEase((level - .2) / .8);
    // Reach zero at the last drawable sample on either side of a gap.
    const time = (origin + f) * 24;
    const hour = Math.floor(time);
    let weight = 1;
    if (fadeCoverage) {
      const blend = skyEase(time - hour);
      const left = coverageAt(hour);
      const right = coverageAt(hour + 1);
      weight = left + (right - left) * blend;
    }
    for (let j = 0; j < rings.length; j++) {
      const fill = hasRange ? skyEase(h - min - j) : 0;
      // The faint scale stays readable even when the blue contour disappears.
      const base = .13 * skyEase((rise - j) * 5);
      const strength = (base + weight * alpha * fill * (.53 - base)) / (1 + .26 * j);
      rings[j].addColorStop(f, `rgba(255,255,255,${strength})`);
    }
    edge.addColorStop(f, "rgba(149,246,233," + weight * (hasRange ? alpha : .78) + ")");
  }

  // The optional metre marks share the radius scale of the tide curve.
  if (rings.length) {
    c.save();
    c.strokeStyle = "rgba(255,255,255,.23)";
    c.lineWidth = 1.25;
    c.setLineDash([3, 5]);
    c.beginPath();
    c.arc(0, 0, 201, 0, 2 * pi);
    c.stroke();
    c.restore();
  }
  c.lineWidth = 1.45;
  rings.forEach((gradient, j) => {
    if ((j + 1) * spacing > radialSpan + waveLimit) return;
    c.strokeStyle = gradient;
    c.beginPath();
    c.arc(0, 0, 201 + (j + 1) * spacing, 0, 2 * pi);
    c.stroke();
  });
  // Short half-metre arcs at high water keep the full rings easy to count.
  // Omit them when the scale is too crowded to separate the marks.
  if (rings.length && spacing >= 10) {
    c.lineWidth = 1.35;
    for (let i = 0; i < steps; i++) {
      const h = heights[i], prev = heights[(i + steps - 1) % steps], next = heights[(i + 1) % steps];
      if (h == null || prev == null || next == null || !(h > prev && h >= next)) continue;
      // Interpolate the peak between samples so the marks stay steady during a drag.
      const offset = .5 * (next - prev) / (2 * h - prev - next);
      const peak = start + 2 * pi * (i + offset) / steps;
      const strength = skyEase(((h - min) / rise - .2) / .8) * skyEase((spacing - 10) / 2);
      for (let j = 0; j < rings.length; j++) {
        const fill = skyEase((h - min - j - .4) * 10);
        if (!fill) break;
        c.strokeStyle = `rgba(255,255,255,${.34 * strength * fill / (1 + .26 * j)})`;
        c.beginPath();
        c.arc(0, 0, 201 + (j + .5) * spacing, peak - .085, peak + .085);
        c.stroke();
      }
    }
  }
  const available = waves?.filter(row => Number.isFinite(row?.height)) ?? [];
  const totalWeight = available.reduce((sum, row) => sum + (row.opacity ?? 1), 0);
  const centre = totalWeight ? available.reduce((sum, row) => sum + row.height * (row.opacity ?? 1), 0)
    / totalWeight : 0;
  const values = available.map(row => centre + (row.height - centre) * (row.opacity ?? 1));
  const low = Math.min(...values);
  const range = Math.max(.2, Math.max(...values) - low);
  const contour = Array.from({length: steps + 1}, (_, i) => {
    const hour = (origin + i / steps) * 24;
    const angle = a(hour * 60);
    const h = waves && rows?.length ? rollingHeight(waveAt, +clock.currentDate, i / steps)
      : waves ? waveHeightAt(waves, hour) : null;
    let radius;
    if (tide) {
      if (heights[i] == null) return null;
      const base = 201 + (heights[i] - min) * spacing;
      // Only deviations from the forecast mean affect the tide curve.
      // Give them 10% of the tide scale, capped at 10% of the dial's radial span.
      const waveScale = Math.min(.1 * spacing, waveLimit / range);
      radius = base + (h == null ? 0 : Math.max(-waveLimit, Math.min(waveLimit, (h - centre) * waveScale)));
    } else {
      if (h == null) return null;
      const relative = Math.max(0, Math.min(1, (h - low) / range));
      // Keep the low wave position fixed and limit the outward excursion.
      const inner = 199 + 19 * low / (low + 1.6);
      radius = inner + (201 + radialSpan - inner) * relative;
    }
    // A travelling surface ripple never changes the tide samples, metre marks
    // or brightness. Keep its excursion below two pixels on a 390 px phone.
    if (seconds != null && h > 0) {
      const phase = hour * pi / 12;
      const swell = .72 * Math.sin(7 * phase - seconds * .82)
        + .28 * Math.sin(11 * phase - seconds * 1.17);
      radius += 2.5 * h / (h + .6) * swell;
    }
    return {radius, dx: Math.cos(angle), dy: Math.sin(angle)};
  });
  function trace(interior = false) {
    c.beginPath();
    let connected = false;
    for (const point of contour) {
      if (!point) {
        if (interior && connected) c.lineTo(0, 0);
        connected = false;
        continue;
      }
      const {radius, dx, dy} = point;
      if (interior && !connected) c.moveTo(0, 0);
      if (connected || interior) c.lineTo(radius * dx, radius * dy);
      else c.moveTo(radius * dx, radius * dy);
      connected = true;
    }
  }
  c.lineJoin = "round";
  c.strokeStyle = tide || fadeCoverage ? edge : "rgba(149,246,233,.78)";
  if (glow > 0) {
    // As on the sunlight arc, only the blurred light of the wide strokes
    // reaches the canvas. The glow follows the same fade as the fine core.
    c.save();
    // Clip the bloom to the water side. Stroke the outer edge separately.
    trace(true);
    c.clip();
    const scale = c.getTransform().a;
    const offset = c.canvas.width / scale + 300;
    c.translate(-offset, 0);
    c.shadowOffsetX = offset * scale;
    c.globalCompositeOperation = "screen";
    trace();
    for (const [width, blur, opacity, color] of [
      [16, 25, .24, "#35bdcb"],
      [6, 10, .38, "#46dcd5"],
      [2.5, 4, .48, "#80f6eb"]
    ]) {
      c.lineWidth = width;
      c.shadowBlur = blur * scale;
      c.shadowColor = color;
      c.globalAlpha = Math.min(1, glow * opacity);
      c.stroke();
    }
    c.restore();
  }
  if (series && series.estimated(+clock.currentDate)) c.setLineDash([3, 6]);
  trace();
  c.lineWidth = 1.7;
  c.stroke();
  c.restore();
}

class WindRibbons {
  slots = [];

  update(hours, now, instant, travelling = false) {
    // During a jump, a new direction can arrive every frame. Include the
    // elapsed frame in the blend so repeated changes never freeze a ribbon.
    const duration = travelling ? 90 : 420;
    const elapsed = Math.min(duration / 2, Math.max(0, now - (this.lastUpdate ?? now)));
    this.lastUpdate = now;
    this.active = false;
    return hours.map((row, i) => {
      const speed = row?.from == null ? 0 : row.speed || 0;
      const from = row?.from ?? 0;
      let slot = this.slots[i];
      if (!slot || instant) {
        this.slots[i] = { speed, from, value: { speed, from }, start: -Infinity, duration };
        return this.slots[i].value;
      }
      if (slot.speed !== speed || slot.from !== from ||
          (slot.duration > duration && now - slot.start < slot.duration)) {
        const old = slot.value;
        const angle = old.speed ? old.from : from;
        const turn = speed ? ((from - angle + 540) % 360) - 180 : 0;
        slot = this.slots[i] = { speed, from, old, angle, turn,
          start: travelling ? now - elapsed : now, duration };
      }
      const f = Math.min(1, (now - slot.start) / slot.duration);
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
