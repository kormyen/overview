"use strict";

// Use displayed time for both brightness and spread. A jump past the
// five-minute fade must leave no trace of the previous frame.
function drawRainbows(c, width, height, angle, scene, date, blackout, seconds, glow, dot, hdr) {
  const minutes = scene.layers.rainbows;
  minutes.forEach((minute, i) => {
    const strength = scene.rainbowStrength?.[i] ?? rainbowOpacity(scene.t - minute);
    if (!strength) return;
    // During the fade, tomorrow's forecast can occupy the same tick.
    // Draw only the stronger one so the two images do not add together.
    if (minutes.length > 1 && minutes.some((other, j) => other === minute &&
        (scene.rainbowStrength[j] > strength || (j < i && scene.rainbowStrength[j] === strength)))) return;
    const time = scene.rainbowTimes?.[i];
    const upcoming = time == null ? scene.t <= minute : date <= time;
    drawRainbow(c, width, height, angle(minute), strength * (1 - blackout),
      seconds, glow, dot, upcoming ? 1 : strength, hdr);
  });
}

// Draw separately so the time marker can fade each rainbow independently
// without invalidating the cached forecast or waiting for a weather crossfade.
let rainbowLayer;
function drawRainbow(target, width, height, angle, opacity, seconds, glow, dot, opening = 1, hdr) {
  if (opacity <= 0) return;
  const reach = Math.min(width / Math.abs(Math.cos(angle)), height / Math.abs(Math.sin(angle))) / 2 - SKY_TRACK_RADIUS;
  if (reach <= 0) return;
  // Apply one fade to the combined bands, bloom and sparkles. Keep the
  // mask off the main canvas so it cannot erase the sky or tide.
  rainbowLayer ??= document.createElement("canvas");
  const c = rainbowLayer.getContext("2d");
  const scale = Math.min(2, 1536 / (reach + 42));
  const w = Math.ceil((reach + 42) * scale / 64) * 64;
  if (rainbowLayer.width !== w) rainbowLayer.width = w;
  if (rainbowLayer.height !== 960) rainbowLayer.height = 960;
  c.clearRect(0, 0, w, 960);
  c.save();
  c.translate(42 * scale, 480);
  c.scale(scale, scale);
  const pi = Math.PI;
  // Start the spectrum just behind the rim. Its axis stays on the event minute.
  const colors = ["174,103,255", "52,126,255", "25,246,255", "84,255,172", "255,249,94", "255,171,64", "255,80,126"];
  const spread = Math.min(1, 190 / reach);
  const core = .25;
  const length = 480;
  // Shift the inner colour bands while keeping the rainbow centred on its time.
  const shimmer = seconds != null ? .28 * Math.sin(seconds * .83 + angle) : 0;
  const bandAngle = (i, half) => (i - 3 + shimmer) * half / 4.6;
  for (const [width, alpha] of [[1.02, .44], [.58, .64], [.36, .86], [core, 1]]) {
    const spectrum = c.createConicGradient(-pi, -14, 0);
    const half = Math.atan(width * spread) / (2 * pi);
    spectrum.addColorStop(.5 - half, `rgba(${colors[0]},0)`);
    colors.forEach((color, i) => spectrum.addColorStop(.5 + bandAngle(i, half), `rgb(${color})`));
    spectrum.addColorStop(.5 + half, `rgba(${colors.at(-1)},0)`);
    c.fillStyle = spectrum;
    c.globalAlpha = alpha * (1 - Math.abs(shimmer) * .32);
    c.fillRect(0, -length / 2, reach, length);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = "screen";
  // Cool reflected light runs alongside the spectrum without obscuring it.
  const halo = Math.min(190, reach);
  for (const f of [.3, .56, .82, 1]) {
    const radius = halo * f;
    glow(reach * f, -radius * .26, radius * .9, "38,97,255", .58, c);
    glow(reach * f, -radius * .095, radius * .45, "66,228,255", .52, c);
    glow(reach * f, radius * .14, radius * .52, "255,159,104", .29, c);
  }
  glow(reach * .8, halo * .21, halo * .56, "255,114,69", .52, c);
  // Stable positions with independent pulses keep the facets from flickering.
  const time = seconds ?? 0;
  // Add a narrow luminous centre and a wider halo, both tapered at the dial.
  const bloom = c.createConicGradient(-pi, -14, 0);
  for (const [offset, color] of [
    [-.64, "#433aff00"], [-.25, "#534fff70"], [-.1, "#13bfffbd"],
    [0, "#d9ffffd9"], [.095, "#ffed89a6"], [.22, "#ff567b63"], [.62, "#ff528000"]
  ]) bloom.addColorStop(.5 + Math.atan(offset * spread) / (2 * pi), color);
  c.globalAlpha = .94 + .06 * Math.sin(time * .89);
  c.fillStyle = bloom;
  c.fillRect(0, -length / 2, reach, length);
  c.globalAlpha = 1;
  const sweep = .53 + .32 * Math.sin(time * .89);
  glow(reach * sweep, 0, Math.min(70, reach * .36), "122,255,248", .38, c);
  // Keep each facet on a moving stop of the core gradient.
  const sparks = hdr ? [] : null;
  const facets = [2, 6, 1, 4, 0, 5];
  for (let i = 0; i < facets.length; i++) {
    const band = facets[i], color = colors[band];
    const f = .22 + .13 * i;
    const x = f * reach;
    const y = (x + 14) * Math.tan(bandAngle(band, Math.atan(core * spread)));
    const pulse = (.5 + .5 * Math.cos(time * (1.6 + .24 * (i % 6)) + i * 2.41)) ** 6;
    const brilliance = (.14 + .86 * pulse) * skyEase(f * 5);
    c.globalAlpha = brilliance;
    dot(x, y, .45 + pulse * .86, `rgb(${color})`, c);
    if (pulse < .08) continue;
    glow(x, y, 13 + 10 * pulse, color, .86, c);
    const r = (3 + i % 7) * pulse;
    sparks?.push([x, y, r, brilliance]);
    c.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = k * pi / 4 - angle + .2;
      const radius = k % 2 ? .12 * r : k % 4 ? .66 * r : r;
      c.lineTo(x + radius * Math.cos(a), y + radius * Math.sin(a));
    }
    c.fillStyle = `rgb(${color})`;
    c.fill();
  }
  c.globalAlpha = 1;
  glow(0, 0, 42, "255,241,203", .65, c);
  glow(0, 0, 14, "255,254,236", 1, c);
  dot(0, 0, 2.2, "#fffef2", c);
  const fade = c.createLinearGradient(0, 0, reach, 0);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(.45, "rgba(255,255,255,.58)");
  fade.addColorStop(.85, "rgba(255,255,255,.08)");
  fade.addColorStop(1, "transparent");
  c.globalCompositeOperation = "destination-in";
  c.globalAlpha = 1;
  c.fillStyle = fade;
  c.fillRect(-42, -480 / scale, w / scale, 960 / scale);
  c.restore();

  target.save();
  target.rotate(angle);
  target.translate(SKY_TRACK_RADIUS, 0);
  target.scale(1, .015 + .985 * skyEase(opening));
  target.globalAlpha *= .72 * opacity;
  target.drawImage(rainbowLayer, -42, -480 / scale, w / scale, 960 / scale);
  if (hdr) {
    const mask = hdr.c;
    mask.save();
    mask.setTransform(target.getTransform());
    mask.globalAlpha = opacity * (hdr.level.rainbow - 1) / 5;
    mask.drawImage(rainbowLayer, -42, -480 / scale, w / scale, 960 / scale);
    for (const [x, y, r, brilliance] of sparks)
      hdr.spot(x, y, r, hdr.level.sparkles, brilliance * opacity * (1 - x / reach));
    hdr.spot(0, 0, 3, hdr.level.sparkles, opacity);
    mask.restore();
  }
  target.restore();
}
