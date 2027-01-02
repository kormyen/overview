"use strict";

// Trail the Moon, but centre the light on the displayed time so reversing
// playback cannot jump the glow to the opposite side of its exposure.
function mapExposure(date, lat, lon, radius, blur) {
  const count = 2 * Math.ceil(Math.abs(blur) * 12);
  const samples = [];
  const step = 7200000 * Math.abs(blur) / (count || 1);
  for (let i = count; i > 0; i--) {
    const at = new Date(+date - Math.sign(blur) * step * i);
    const lightAt = new Date(+date + step * (i - count / 2 - .5));
    samples.push({sun: globeSunlight(lightAt, lat, lon, radius),
      moonLightSource: globeSunlight(at, lat, lon, radius),
      moon: moonOrbitPosition(at, lat, lon, radius)});
  }
  return samples;
}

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

// Light starts at sunrise and lingers at the sunset end as daylight fades.
function sunlightSweep(progress, position, dusk) {
  const distance = dusk ? 1 - position : position;
  return skyEase((progress * 1.32 - distance) / .32);
}

// Centre the colour change on the local UV peak. Keep weak winter days softer.
function daylightTint(uv, peak, distance, nightLength) {
  if (distance <= 0) return 0;
  const strength = uv == null
    ? Math.sin(Math.PI * distance / Math.max(1, 1440 - nightLength)) ** 2
    : uv / (.75 * (peak ?? 9) + 2.25);
  return skyEase(distance / 90) * (skyEase(strength) - .32);
}

// Map follows the same solar elevation as the globe, even when the local
// date changes or the Sun never sets. The sky fades use minutes from the
// horizon, so express the angle at four minutes per degree of Earth rotation.
function mapSunlight(date, lat, lon, minute) {
  const distance = (solarElevation(date, lat, lon) - TWILIGHT_DAY) * 4;
  return {day: distance > 0, distance, edge: minute};
}

// Keep the horizon glow intact. Map uses four minutes per degree of elevation.
function sunGlowScale(mapSky, distance) {
  return mapSky ? 1 + 1.2 * skyEase((distance - 40) / 60) : 1;
}

// The UV reading stays available in Map without colouring the sky or clouds.
function skyUV(scene, mode) {
  if (mode === "map") return null;
  if (!scene.example) return scene.uv;
  const {rise, set} = scene.band;
  const progress = (scene.t / 1440 - rise) / (set - rise);
  return 9 * Math.sin(Math.PI * Math.max(0, Math.min(1, progress))) ** 2;
}

function DrawSky(shared, refresh) {
  const pi = Math.PI;
  let weather = new WeatherFade(), lastWeatherLevel, lastMode;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const art = refresh && new StaticWeather(refresh);
  this.loadingWeather = () => !!art?.pending;
  const clouds = new CloudLayer(art);
  let backdrop, lightSky, particles, snowing;
  this.animateLight = now => lightSky.draw(now, clouds, particles, snowing);
  const tracks = new DialTracks();
  const ribbons = new WindRibbons();
  const meteors = new MeteorShower();
  let previewKind, previewStart, spin, tideCache;
  const stars = new NightSky();
  const marks = new DialLayer();
  const globe = new DrawGlobe();
  let limbGlow, limbGlowKey;
  this.hideWeather = () => {
    clouds.hide();
    if (weather.target) weather = new WeatherFade();
  };

  this.animationEnabled = () => !reduced.matches && settings.quality !== "Low";

  this.display = (c, x, y, clock, scene, series, degrees, quality, paused, lightweight = false, hdr) => {
    if (!lightweight && lightSky) {
      lightSky.canvas.remove();
      lightSky = particles = null;
    }
    const { band, t, kind, hours, moonPhase } = scene;
    const preview = scene.example && !scene.shadow && (kind === "blood" || kind === "eclipse");
    const now = performance.now();
    const instant = reduced.matches || paused;
    const animated = this.animationEnabled();
    const moving = animated && !paused;
    const cost = this.cost = {stars: 0, wind: 0, rain: 0, snow: 0, clouds: 0, weather: 0};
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
    const discRadius = 10;
    const markerRadius = shadow && kind === "eclipse" ? discRadius + depth * 3.4 : discRadius;
    const blackout = this.blackout = settings.timeOfDay.value ? shadow?.blackout || 0 : 0;
    // Fade the broad daylight bloom early. At totality only the rim emits light.
    const sunBloom = kind === "eclipse" ? (1 - depth) ** 4 : 1;
    const scale = shared.size.height / SKY_SIZE,
      width = (x * 2) / scale,
      height = (y * 2) / scale;
    const mode = readViewMode();
    const mapMode = mode === "map";
    const showWind = !mapMode && settings.wind.value;
    const trackRadius = skyTrackRadius(mode);
    const rotation = (scene.example ? 0 : ((180 - degrees) * pi) / 180) + skyDialTurn(mode);
    const a = (minute) => skyMinuteAngle(minute, rotation);
    const rise = band.rise * 1440,
      set = band.set * 1440;
    const globeLat = this.globeLocation?.lat ?? scene.lat;
    const globeLon = this.globeLocation?.lon ?? scene.lon;
    const mapSky = mapMode && !scene.example;
    const { day, distance: dist, edge } = mapSky
      ? mapSunlight(clock.currentDate, globeLat, globeLon, t)
      : sunlightAt(band, t);
    const nightLength = band.missing ? (day ? 0 : 1440) : (rise - set + 1440) % 1440;
    const light = skyEase((dist + 80) / 180),
      tw = Math.exp(-(((dist + 9) / 48) ** 2)),
      night = skyEase(-dist / 100),
      sunWeight = skyEase((dist + 12) / 24);
    const uv = skyUV(scene, mode);
    const showUV = settings.uv.value && settings.timeOfDay.value && day && uv != null && kind !== "eclipse";
    const glowScale = sunGlowScale(mapSky, dist);
    const gain = 2;
    const px = trackRadius * Math.cos(a(t)),
      py = trackRadius * Math.sin(a(t));
    const globeZoom = this.globeZoom || 1;
    const earthRadius = GLOBE_RADIUS * globeZoom;
    const hasGlobe = mapMode && Number.isFinite(globeLat) && Number.isFinite(globeLon);
    const moonOrbit = hasGlobe ? moonOrbitPosition(clock.currentDate, globeLat, globeLon, earthRadius) : null;
    const sun = hasGlobe ? globeSunlight(clock.currentDate, globeLat, globeLon, earthRadius)
      : {x: px, y: py, strength: 1};
    const moon = moonOrbit || {x: px, y: py, visibility: 1};
    const exposure = hasGlobe && clock.spinBlur
      ? mapExposure(clock.currentDate, globeLat, globeLon, earthRadius, clock.spinBlur) : null;
    const phaseCos = Math.cos(2 * pi * moonPhase);
    const illuminated = sun.fraction ?? (1 - phaseCos) / 2;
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

    function outsideRim(paint) {
      if (!mapMode) {
        paint();
        return;
      }
      c.save();
      c.beginPath();
      c.rect(-width, -height, width * 2, height * 2);
      c.arc(0, 0, earthRadius, 0, 2 * pi, true);
      c.clip("evenodd");
      paint();
      c.restore();
    }
    function background() {
      const ex = mapMode ? sun.x : trackRadius * Math.cos(a(edge)),
        ey = mapMode ? sun.y : trackRadius * Math.sin(a(edge));
      c.fillStyle = "#2e3136";
      c.fillRect(-width / 2, -height / 2, width, height);
      function wash(rgb, k) {
        c.fillStyle = "rgba(" + rgb + "," + Math.min(1, k) + ")";
        c.fillRect(-width / 2, -height / 2, width, height);
      }
      // Keep a faint navy floor at new moon. Totality has its own blackout.
      const darkness = night * (1 - illuminated * moon.visibility);
      wash([6 - 4 * darkness, 19 - 16 * darkness, 70 - 62 * darkness], night + 0.62 * tw);
      // In Map the maximum elevation is 90 degrees (360 equivalent minutes).
      const dayTint = daylightTint(uv, scene.daily?.uv, dist, mapSky ? 720 : nightLength);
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
      sky(sun.x, sun.y, [26 + 46 * dayTint, 175 + 17 * dayTint, 192 + 31 * dayTint], .43 * light * sun.strength);
      // Fade the directional wash when the Moon passes through the centre.
      const moonDirection = mapMode ? Math.min(1, Math.hypot(moon.x, moon.y) / earthRadius) : 1;
      sky(moon.x, moon.y, "32,67,162", .44 * night * (1 - .94 * darkness) * moon.visibility * moonDirection);
      sky(ex, ey, "235,53,92", .68 * tw * sun.strength);
      outsideRim(() => {
        glow(ex, ey, 405, "232,75,88", tw * .76 * gain * sun.strength);
        glow(ex, ey, 206, "255,146,87", tw * .77 * gain * sun.strength);
        const strength = light * gain * sunBloom * glisten * sun.strength;
        c.save();
        c.globalCompositeOperation = "screen";
        glow(sun.x, sun.y, 365 * glowScale, "255,162,82", .32 * strength);
        glow(sun.x, sun.y, 168 * glowScale, "255,175,66", .43 * strength);
        c.restore();
      });
      if (uvGlow) {
        glow(px * 1.43, py * 1.43, 188, "157,95,255", .32 * uvGlow);
        glow(px * 1.33, py * 1.33, 129, "255,104,113", .32 * uvGlow);
        glow(px * 1.17, py * 1.17, 81, "255,147,54", .44 * uvGlow);
      }
      if (sunWeight < 1 && moon.visibility) {
        const strength = (1 - sunWeight) * gain * moonLight * (1 - depth) * moon.visibility;
        outsideRim(() => {
          glow(moon.x, moon.y, 370, "84,151,255", strength * (.14 + .34 * night));
          glow(moon.x, moon.y, 109, "176,216,255", strength * (.23 + .29 * night));
        });
      }

      const [red, green, blue, alpha, storm] = !mapMode && scene.extreme && !scene.extreme.window ? scene.extreme.tint : weather.tint;
      if (alpha) wash([red, green, blue], alpha);
      if (storm) {
        // Place the colour behind the storm, fading back to the sky across the dial.
        const reach = Math.min(width / Math.abs(Math.cos(a(t))), height / Math.abs(Math.sin(a(t)))) / 2;
        const x = px * reach / trackRadius, y = py * reach / trackRadius;
        sky(x, y, "69,35,148", storm * .68);
        glow(x, y, Math.min(width, height) * .93, "133,58,239", storm * .64);
      }
      if (depth) {
        const solar = kind === "eclipse";
        const source = solar ? sun : moon;
        const gradient = c.createRadialGradient(source.x, source.y, 0, source.x, source.y, Math.hypot(width, height) / 2 + trackRadius);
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
      if (!mapMode && kind === "meteors") {
        wash("2,4,25", .73);
        glow(-Math.sin(rotation) * width * .26, Math.cos(rotation) * height * .26, 535, "99,53,184", .48);
      }
    }
    const simplifyStars = moving && quality.stars;
    function starField() {
      if (night > 0 && (mapMode || nightLength > 0)) {
        const start = performance.now();
        stars.draw(
          c,
          scene.example ? "Pacific/Auckland" : clock.zone,
          globeLat,
          globeLon,
          width,
          height,
          mapMode ? 0 : a(band.missing ? 0 : set),
          mapMode ? 2 * pi : (nightLength * pi) / 720,
          night,
          moon.x,
          moon.y,
          dot,
          glow,
          moving ? seconds : null, simplifyStars, mapMode, hdr
        );
        cost.stars = performance.now() - start;
      }
    }
    function wind() {
      const segments = moving && quality.wind ? 16 : 26;
      const values = ribbons.update(scene.windHours || hours, now, instant || scene.example,
        clock.jumping || clock.fastTravel);
      for (let j = 0; j < 24; j++) {
        const { from: d, speed: v } = values[j] || {},
          u = a(j * 60),
          k = Math.max(0, Math.min(1, (v - 5) / 14)),
          alpha = 0.6 * k * k * (3 - 2 * k);
        if (!alpha || !Number.isFinite(d) || !(v > 0)) continue;
        const x = 103 * Math.cos(u), y = 103 * Math.sin(u);
        const angle = d * pi / 180, l = 5 + v * .63;
        if (lightweight) lightSky.wind.push({
          x, y, dx: -l * Math.sin(angle), dy: l * Math.cos(angle),
          speed: .26 + .45 * k, phase: j * .37, alpha
        });
        c.save();
        c.translate(x, y);
        c.rotate(angle);
        const ink = "#bde7de",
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
            for (let n = 0; n <= segments; n++) {
              let f = side === 1 ? n / segments : 1 - n / segments,
                x = 0.85 * Math.sin(f * 6 - phase * 4) * Math.sin(pi * f);
              c.lineTo(x + side * 0.8 * (0.28 + 1.52 * f), l * (2 * f - 1));
            }
          c.closePath();
          c.fill();
        }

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
          arc(trackRadius, Math.min(head, tail), Math.max(head, tail), "#55bcff", width * (.35 + .65 * f));
        }
      }
      c.globalAlpha = 1;
      glow(trackRadius * Math.cos(head), trackRadius * Math.sin(head), 88, "61,167,255", strength * .85);
      c.restore();
    }
    function drawOrbitMoon(c, moon, light, gain, earthRadius, opacity = 1, source = sun) {
      if (!moon.visibility) return;
      c.save();
      if (!moon.front) {
        c.beginPath();
        c.rect(-width, -height, width * 2, height * 2);
        c.arc(0, 0, earthRadius, 0, 2 * pi, true);
        c.clip("evenodd");
      }
      c.translate(moon.x, moon.y);
      const radius = moon.discRadius;
      c.globalAlpha = moon.opacity * opacity;
      glow(0, 0, radius * 3.2, "171,201,238", .35 * light * gain * moon.visibility);
      c.globalAlpha = opacity;
      dot(0, 0, radius, "#46505c");
      c.globalAlpha = moon.opacity * opacity;
      // Rotate the bright side towards the same Sun that lights the globe.
      // The signed radius moves the terminator continuously through half light.
      c.rotate(source.angle);
      c.beginPath();
      c.arc(0, 0, radius, -pi / 2, pi / 2);
      const terminator = 1 - 2 * source.fraction;
      c.ellipse(0, 0, Math.abs(terminator) * radius, radius, 0, pi / 2, 1.5 * pi, terminator > 0);
      c.fillStyle = "#fbfcff";
      c.fill();
      c.restore();
    }
    function limbGradient(target) {
      const gradient = target.createConicGradient(0, 0, 0);
      const stops = 180;
      for (let i = 0; i <= stops; i++) {
        const angle = i / stops * 2 * pi;
        let light = limbLightAt(angle, sun);
        if (exposure) {
          for (const sample of exposure) light += limbLightAt(angle, sample.sun);
          light /= exposure.length + 1;
        }
        gradient.addColorStop(i / stops, `rgba(255,${176 + 50 * light},${78 + 70 * light},${light})`);
      }
      return gradient;
    }
    function drawLitLimb(c, date, lat, lon, zoom) {
      const radius = GLOBE_RADIUS * zoom;
      const reach = 34;
      const extent = radius + reach;
      const scale = Math.min(2, Math.abs(c.getTransform().a) || 1);
      const size = Math.max(2, Math.min(768, Math.ceil(extent * 2 * scale)));
      const key = [Math.round(+date / 1000), lat.toFixed(4), lon.toFixed(4), zoom.toFixed(3), size, clock.spinBlur || 0].join("/");
      if (limbGlowKey !== key) {
        limbGlow ??= document.createElement("canvas");
        if (limbGlow.width !== size) limbGlow.width = limbGlow.height = size;
        const layer = limbGlow.getContext("2d");
        layer.setTransform(size / (extent * 2), 0, 0, size / (extent * 2), size / 2, size / 2);
        layer.clearRect(-extent, -extent, extent * 2, extent * 2);
        const bloom = layer.createRadialGradient(0, 0, Math.max(0, radius - 1.5), 0, 0, radius + reach);
        bloom.addColorStop(0, "rgba(255,214,140,0)");
        bloom.addColorStop(.05, "rgba(255,206,124,.95)");
        bloom.addColorStop(.18, "rgba(255,176,82,.52)");
        bloom.addColorStop(.46, "rgba(255,150,64,.16)");
        bloom.addColorStop(1, "rgba(255,132,48,0)");
        layer.fillStyle = bloom;
        layer.beginPath();
        layer.arc(0, 0, radius + reach, 0, 2 * pi);
        layer.arc(0, 0, Math.max(0, radius - 1.2), 0, 2 * pi, true);
        layer.fill("evenodd");
        // The next frame reuses this canvas and must paint before masking.
        layer.save();
        layer.globalCompositeOperation = "destination-in";
        layer.fillStyle = limbGradient(layer);
        layer.fillRect(-extent, -extent, extent * 2, extent * 2);
        layer.restore();
        limbGlowKey = key;
      }
      c.save();
      c.beginPath();
      c.rect(-width, -height, width * 2, height * 2);
      c.arc(0, 0, radius, 0, 2 * pi, true);
      c.clip("evenodd");
      c.globalCompositeOperation = "screen";
      c.drawImage(limbGlow, -extent, -extent, extent * 2, extent * 2);
      c.strokeStyle = limbGradient(c);
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(0, 0, radius + .4, 0, 2 * pi);
      c.stroke();
      c.restore();
    }
    function dial() {
      const {sun, moons} = tracks.at(clock, scene);
      const start = sun.centre - sun.length / 2;
      // Keep the forecast peak during the day. Ease its offset to zero
      // near midnight so switching forecasts cannot move the glow abruptly.
      const uvHours = settings.uv.value && !scene.example ? hours : null;
      const offset = uvHours ? arcDelta(sunlightPeak(band), sunlightPeak(band, uvHours)) : 0;
      const peak = a(sun.centre + offset * skyEase(Math.min(t, 1440 - t) / 180));
      const x0 = trackRadius * Math.cos(peak), y0 = trackRadius * Math.sin(peak);
      c.lineCap = "round";
      // The gold stroke is translucent. Leave its entire sector clear of blue.
      c.save();
      c.lineCap = "butt";
      c.globalAlpha = .38 + .28 * night;
      for (const moon of moons) {
        for (const [from, to] of nightSegments(moon, sun)) {
          arc(trackRadius, a(from), a(to), "rgba(160,202,255,.13)", 3);
          arc(trackRadius, a(from), a(to), "rgba(221,239,255,.8)", .85);
        }
      }
      c.restore();
      if (sun.length)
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
          const falloff = [[0, 1], [.16, .88], [.33, .57], [.53, .21], [.8, .04], [1, 0]];
          const sweeping = !instant && sunWeight > 0 && sunWeight < 1;
          const span = sun.length / 1440;
          // Keep the conic seam in the night portion, away from the rounded caps.
          const margin = (1 - span) / 2;
          const g = sweeping ? c.createConicGradient(a(start) - 2 * pi * margin, 0, 0)
            : c.createRadialGradient(x0, y0, 0, x0, y0, 296);
          function stop(offset, v, illumination) {
            const b = illumination * v;
            const alpha = blur ? Math.min(1, opacity * gain * b * v * glisten) : .16 + .84 * b;
            g.addColorStop(offset, `rgba(255,${175 + 72 * b},${90 + 122 * b},${alpha})`);
          }
          if (sweeping) {
            for (let i = 0; i <= 64; i++) {
              const f = i / 64;
              const angle = a(start) + f * span * 2 * pi;
              const distance = Math.min(1, 2 * trackRadius * Math.abs(Math.sin((angle - peak) / 2)) / 296);
              let j = 1;
              while (falloff[j][0] < distance) j++;
              const [x, v] = falloff[j - 1], [end, target] = falloff[j];
              const intensity = v + (target - v) * (distance - x) / (end - x);
              stop(margin + f * span, intensity, sunBloom * sunlightSweep(sunWeight, f, edge === set));
            }
          } else {
            for (const [s, v] of falloff) stop(s, v, light);
          }
          arc(trackRadius, a(start), a(start + sun.length), g, stroke);
          c.restore();
        }
      function endpoints(track, color, halo, rgb, strength) {
        for (const side of [-1, 1]) {
          const alpha = side < 0 ? track.riseDot : track.setDot;
          if (!alpha) continue;
          const minute = track.centre + side * track.length / 2;
          const angle = a(minute);
          const x = trackRadius * Math.cos(angle), y = trackRadius * Math.sin(angle);
          c.save();
          c.globalAlpha *= alpha;
          // Keep the solid moon dot on the gold line without a blue halo there.
          const clearance = Math.abs(arcDelta(sun.centre, minute)) - sun.length / 2;
          const fade = track === sun || !sun.length ? 1 : skyEase(clearance / 20);
          glow(x, y, halo, rgb, strength * fade);
          dot(x, y, 1.6, color);
          c.restore();
        }
      }
      for (const moon of moons) endpoints(moon, "#e3f4ff", 12, "165,215,255", .48 * (.38 + .28 * night));
      endpoints(sun, "#edbd81", 8, "255,166,82", .23);
      // Dim the dial by up to half, keeping the eclipse ring at full brightness.
      if (blackout) {
        c.fillStyle = "rgba(0,0,0," + .5 * blackout + ")";
        c.fillRect(-width / 2, -height / 2, width, height);
      }
      c.save();
      c.rotate(a(t));
      c.translate(trackRadius, 0);
      c.rotate(-a(t));
      // Cover the sky while the two discs crossfade.
      if (sunWeight > 0 && sunWeight < 1 && !shadow) dot(0, 0, discRadius, "#fbfcff");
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
        const r = markerRadius;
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
            discRadius,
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
        dot(0, 0, discRadius, `rgb(${71 * shade},${81 * shade},${92 * shade})`);
        if (!illuminated) return;
        c.save();
        if (moonPhase > 0.5 !== Number(settings.latitude.value) > 0) c.scale(-1, 1);
        c.beginPath();
        c.arc(0, 0, discRadius, pi / 2, 1.5 * pi);
        for (let y = -discRadius; y <= discRadius; y += 0.2)
          c.lineTo(-phaseCos * Math.sqrt(Math.max(0, discRadius ** 2 - y * y)), y);
        c.fillStyle = "#fbfcff";
        c.fill();
        c.restore();
      }

      c.restore();
    }
    // Clear cached Clock textures and particles before the first Map frame.
    if (mapMode && lastMode !== mode) {
      this.hideWeather();
      particles = null;
      snowing = false;
      meteors.update(now, false, true);
    }
    lastMode = mode;
    const {layers} = scene;
    const {rain, fog, snow, storms} = layers;
    const travelling = clock.jumping || clock.fastTravel || Math.abs(clock.travelRate) >= 7200;
    const weatherStart = performance.now();
    let visible = false;
    if (!mapMode) {
      const event = kind === "aurora" || kind === "meteors" ? kind : "";
      const auroraNight = event === "aurora" ? [band.missing ? 0 : set, nightLength] : null;
      const effects = [rain, fog, snow, storms, auroraNight];
      visible = event || effects.some((values) => values?.length);
      const weatherLevel = moving && quality.weather ? 2 : 0;
      const key = visible ? JSON.stringify([width, height, Math.round(rotation * 1000), effects, event, moving, !moving && art?.version, lightweight && !blackout]) : null;
      const renderWeather = () => visible
        ? weatherCanvas(width, height, a, layers, kind, rotation, moving, auroraNight, weatherLevel, art, lightweight && !blackout) : null;
      // A change in detail must not start a forecast fade over frozen particles.
      if (visible && key === weather.key && weatherLevel !== lastWeatherLevel) weather.image = renderWeather();
      lastWeatherLevel = weatherLevel;
      weather.update(
        key,
        renderWeather,
        weatherTint(scene),
        now,
        instant || !!scene.debug, travelling
      );
    }
    const setupCost = performance.now() - weatherStart;
    const foreground = c;
    const waterGlow = gain * (1 - depth) * (1 + .16 * Math.sin(seconds * .93));
    const paintWater = () => {
      if (mapMode) {
        if (settings.waves.value) drawUniformWater(c, earthRadius, waterGlow);
        return;
      }
      const tide = settings.tide.value && !!(series || scene.example);
      const waves = settings.waves.value && scene.waves?.some(row => row?.height != null) ? scene.waves : null;
      if (!(tide || waves)) return;
      if (tideCache?.scene !== scene || tideCache.rotation !== rotation) tideCache = {scene, rotation};
      drawSkyTide(c, a, clock, tide ? series : null, tide && scene.example, waves,
        waterGlow, settings.tide.value, false, scene.marineRows, tideCache);
    };
    if (lightweight) {
      lightSky ??= new LightSky(c.canvas);
      c = lightSky.prepare(width, height, scale);
      const source = day ? sun : moon;
      const strength = day ? sunWeight * sun.strength : moonLight * moon.visibility;
      const fade = mapSky ? Math.abs(2 * sunWeight - 1) : 1;
      lightSky.illuminate(source.x, source.y, day, (1 - blackout) * strength * fade,
        mapMode ? earthRadius : 0, glowScale);
    }
    // Automatic also uses the smaller backdrop for large Clock canvases.
    const denseClock = !mapMode && settings.quality === "Automatic" && c.canvas.width * c.canvas.height > 2000000;
    if (paused || this.dragging || denseClock) {
      // Only the broad light gradients use half resolution. Keep point stars,
      // precipitation and the clock on the device-resolution canvas.
      const target = c;
      backdrop ??= document.createElement("canvas");
      const factor = Math.min(.5, 1536 / Math.max(c.canvas.width, c.canvas.height));
      const w = Math.max(1, Math.round(c.canvas.width * factor));
      const h = Math.max(1, Math.round(c.canvas.height * factor));
      if (backdrop.width !== w) backdrop.width = w;
      if (backdrop.height !== h) backdrop.height = h;
      c = backdrop.getContext("2d");
      c.setTransform(w / width, 0, 0, h / height, w / 2, h / 2);
      background();
      c = target;
      c.drawImage(backdrop, -width / 2, -height / 2, width, height);
    } else {
      backdrop = null;
      background();
    }
    // Skip the catalogue entirely when the zoomed globe covers the viewport.
    if (!mapMode || earthRadius < Math.hypot(width, height) / 2) outsideRim(starField);
    c = foreground;
    if (!mapMode) {
      const sunlight = cloudLight(dist, sunBloom * (1 - (weather.tint[4] || 0)));
      if (night && scene.moon && depth < 1) {
        const altitude = SunCalc.getMoonPosition(clock.currentDate, scene.lat, scene.lon).altitude;
        sunlight.moon = night * illuminated * (1 - depth) * skyEase(altitude / .35);
      }
      sunlight.uvGlow = uvGlow;
      sunlight.rain = rain;
      const cloudStart = performance.now();
      // Cached animation holds the live cloud field. Only Low and reduced
      // motion use the separately painted static clouds.
      clouds.update(x * 2, y * 2, scene.cloudLayers || layers, rotation, scene.cloudStyle,
        scene.debug, a(t), sunlight, instant, scene.cloudStart, scene.cloudFraction, animated,
        Math.abs(clock.spinBlur) > .2 || clock.fastTravel, clock.travelRate, quality.clouds, paused);
      if (hdr) {
        hdr.lightSky = lightweight ? lightSky : null;
        const fade = hdrDaylight(dist);
        hdr.marker = {x: px, y: py, radius: markerRadius, kind, daylight: fade.day};
        const visibleSun = sunBloom * (1 - blackout) * (1 - (weather.tint[4] || 0));
        hdr.sunlight = {
          edgeX: SKY_TRACK_RADIUS * Math.cos(a(edge)), edgeY: SKY_TRACK_RADIUS * Math.sin(a(edge)),
          day: light * fade.day * visibleSun, twilight: tw * visibleSun,
          uv: uvGlow * fade.uv * visibleSun,
          clouds: clouds.texture(), drift: clouds.drift, intensity: (clouds.sunResponse || 0) * fade.day * visibleSun,
          rose: sunlight.rose
        };
      }
      if (!lightweight) clouds.draw(c, width, height);
      cost.clouds = performance.now() - cloudStart;
    }
    const extremeStart = performance.now();
    if (!mapMode && scene.extreme) drawExtreme(c, scene.extreme, width, height, seconds, glow, dot);
    if (blackout) {
      c.fillStyle = "rgba(0,0,0," + blackout + ")";
      c.fillRect(-width / 2, -height / 2, width, height);
    }
    const waterStart = performance.now();
    cost.extreme = waterStart - extremeStart;
    if (!mapMode) paintWater();
    cost.water = performance.now() - waterStart;
    if (showWind) {
      const start = performance.now();
      wind();
      cost.wind = performance.now() - start;
    }
    if (!mapMode) {
      const paintStart = performance.now();
      weather.image?.paintFrame?.(seconds, quality, cost);
      particles = lightweight && !blackout && (rain.length || snow.length) ? weather.image?.particles : null;
      snowing = !!snow.length;
      weather.draw(c, -width / 2, -height / 2, width, height, 1 - blackout);
      cost.weather = visible ? Math.max(0, setupCost + performance.now() - paintStart - cost.rain - cost.snow) : 0;
      drawRainbows(c, width, height, a, scene, clock.currentDate, blackout, moving ? seconds : null, glow, dot, hdr);
      const flights = meteors.update(now, kind === "meteors", instant, moving, travelling);
      if (flights.length && !blackout) meteors.draw(c, flights, width, height, rotation, glow, dot, hdr);
    }
    if (hasGlobe) {
      globe.display(c, clock.currentDate, globeLat, globeLon, false, globeZoom, this.globeStyle, clock.spinBlur);
      drawLitLimb(c, clock.currentDate, globeLat, globeLon, globeZoom);
    }
    const trail = exposure ? .65 * Math.abs(clock.spinBlur) : 0;
    function moonTrail(front) {
      for (const sample of exposure) {
        if (sample.moon.front === front)
          drawOrbitMoon(c, sample.moon, moonLight, gain, earthRadius, trail / exposure.length, sample.moonLightSource);
      }
    }
    if (exposure) moonTrail(false);
    if (moonOrbit && !moonOrbit.front) drawOrbitMoon(c, moonOrbit, moonLight, gain, earthRadius, 1 - trail);
    if (mapMode) paintWater();
    if (exposure) moonTrail(true);
    if (moonOrbit && moonOrbit.front) drawOrbitMoon(c, moonOrbit, moonLight, gain, earthRadius, 1 - trail);
    const dialStart = performance.now();
    this.marker = null;
    if (settings.timeOfDay.value) {
      // End the drag guide at the visible rim, including in rotated previews.
      this.marker = {angle: a(t), distance: (trackRadius - markerRadius) * scale};
      if (!mapMode && !scene.example && (clock.spinBlur || clock.trail)) travelTrail(clock.spinBlur || clock.trail);
      if (!mapMode) {
        // Only the sunrise and sunset fades vary between quarter-hour boundaries.
        const markKey = clock.travelRate || travelling ? null :
          [rotation, band.rise, band.set, band.missing, band.full,
            Math.floor(t / 15), Math.floor(t * 2)].join("/");
        marks.draw(c, 0, 0, 194, markKey, target => drawHourMarks(target, shared, a, t, band, true, 179));
        dial();
      }
    }
    if (!mapMode && clock.spinBlur) {
      spin ??= new DialBlur();
      spin.draw(c, clock.spinBlur);
    }
    c.restore();
    cost.dial = performance.now() - dialStart;
    return moving || meteors.active || clouds.active || weather.progress < 1 || (showWind && ribbons.active);
  };
}
