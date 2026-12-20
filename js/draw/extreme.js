"use strict";

// Radius and cloud widths are in dial units. Keep the eye large enough
// to see the time marker, even in the compact variants.
const CYCLONES = [
  // name, eye, wall width, arms, twist, outer cover, asymmetry, second wall
  ["Cloud shield", 154, 87, 2, 3.2, .72, .12, 0],
  ["Deep eye", 125, 64, 3, 4.5, .48, .13, 0],
  ["Spiral rainbands", 170, 38, 2, 3.4, .18, .2, 0],
  ["Double wall", 144, 37, 3, 3.9, .26, .09, 103],
  ["Open eye", 176, 53, 1, 2.7, .27, .74, 0],
  ["Dense core", 97, 108, 4, 5.4, .62, .08, 0],
  ["Wind shear", 151, 74, 2, 2.3, .53, .89, 0],
  ["Wide eye", 196, 46, 3, 4.8, .38, .14, 0],
  ["Cloud towers", 164, 66, 5, 2.5, .29, .26, 0],
  ["Feathered outflow", 137, 65, 2, 6.2, .33, .31, 0]
];

// Build the two rotating cloud layers once per selection. Twisting the
// noise coordinates stretches cloud detail along the curved rainbands.
let cycloneCache;
function cycloneLayers(style) {
  if (cycloneCache?.style === style) return cycloneCache;
  const [, eye, wall, arms, twist, cover, shear, outer] = CYCLONES[style];
  const size = 600, span = 1260;
  const bank = document.createElement("canvas"), mist = document.createElement("canvas");
  bank.width = bank.height = mist.width = mist.height = size;
  const base = bank.getContext("2d"), top = mist.getContext("2d");
  const body = base.createImageData(size, size), veil = top.createImageData(size, size);
  const z = body.data, v = veil.data;
  for (let j = 0; j < size; j++) {
    const y = (j - size / 2) * span / size;
    for (let i = 0; i < size; i++) {
      const x = (i - size / 2) * span / size;
      const r = Math.hypot(x,y);
      if (r < eye - 42 || r > span / 2) continue;
      const angle = Math.atan2(y,x);
      const warp = cloudField(x / 64, y / 64) - .5;
      const d = r - eye + 28 * warp + 5 * Math.sin(5 * angle + style);
      const fade = skyEase((span / 2 - r) / 110);
      const a = angle + twist * Math.log(r / eye);
      const u = Math.cos(a) * r / 95, b = Math.sin(a) * r / 95;
      const folds = cloudField(u + 17, b + style) - .5;
      const towers = cloudField(x / 26 + 9, y / 26) - .5;
      const texture = .44 * folds + .46 * warp + .5 * towers;
      const strength = 1 - shear * (.5 + .5 * Math.cos(angle + .7));
      const rim = Math.exp(-(((d - wall * .54) / wall) ** 2));
      const ring = outer ? Math.exp(-(((d - outer) / 28) ** 2)) : 0;
      const band = skyEase(.43 + .51 * Math.cos(arms * a + warp * 3.2) + folds * .72);
      const clouds = cover + .61 * band + texture - .0011 * Math.max(0, d - 85);
      const density = strength * (rim + ring * .86 + clouds * (1 - .77 * rim));
      const opacity = skyEase((d + 16) / 32) * fade * skyEase(density + .13);
      const relief = .32 * Math.cos(angle - .7) * Math.exp(-Math.abs(d) / 40);
      const light = .43 + .31 * rim + .19 * ring + .15 * band + relief
        + texture * (style === 8 ? 1.08 : .67) - .3 * Math.exp(-Math.abs(d) / 16);
      const k = (j * size + i) * 4;
      z[k] = 32 + 216 * light;
      z[k+1] = 62 + 189 * light;
      z[k+2] = 95 + 161 * light;
      z[k+3] = 239 * opacity;
      v[k] = 203; v[k+1] = 231; v[k+2] = 255;
      v[k+3] = (style === 9 ? 172 : 93) * skyEase((d + 12) / 67) * fade
        * skyEase(.23 + 1.7 * folds + .36 * band) * strength;
    }
  }
  base.putImageData(body, 0, 0);
  top.putImageData(veil, 0, 0);
  return cycloneCache = {style, bank, mist, span};
}

// Illustrations only. These presets never enter the forecast or timeline.
const EXTREME_STYLES = {
  Blizzard: ["Blowing snow"],
  Tornado: ["White rope", "Cloud cone", "Twin funnels", "Silver column", "Swept funnel"],
  Hail: ["Fine ripples", "Skimming ice", "Double echo", "Ice spray", "Crystal burst", "Crescent splash"],
  "Dust storm": ["Amber front"],
  Cyclone: CYCLONES.map(profile => profile[0])
};

function extremeScene(name, style = 0) {
  const scene = exampleScene(0);
  const tint = {
    Blizzard: [68, 95, 131, .78],
    Tornado: [32, 28, 65, .87],
    Hail: [29, 62, 86, .82],
    "Dust storm": [131, 63, 33, .86],
    Cyclone: [23, 40, 74, .92]
  }[name];
  scene.extreme = {name, style, tint};
  // Sample local exposure, in minutes on the fixed 24-hour preview dial.
  if (name === "Cyclone" || name === "Dust storm") {
    const window = name === "Cyclone" ? [660, 1140] : [840, 1080];
    scene.extreme.window = window;
    scene.t = (window[0] + window[1]) / 2;
  }
  if (name === "Blizzard") {
    scene.layers.snow = [[345, 1010, 3.6]];
    scene.kind = "snow";
  }
  return scene;
}

let extremeLayer;
function drawExtreme(c, effect, width, height, time, glow, dot) {
  if (!effect.window) return paintExtreme(c, effect, width, height, time, glow, dot);

  // Mask only the storm. The clock and the rest of the day's sky stay visible.
  const layer = extremeLayer ??= document.createElement("canvas");
  if (layer.width !== Math.ceil(width)) layer.width = Math.ceil(width);
  if (layer.height !== Math.ceil(height)) layer.height = Math.ceil(height);
  const ctx = layer.getContext("2d");
  ctx.clearRect(0, 0, layer.width, layer.height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  const [r, g, b, alpha] = effect.tint;
  ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
  ctx.fillRect(-width / 2, -height / 2, width, height);
  paintExtreme(ctx, effect, width, height, time, glow, dot);

  const [start, end] = effect.window;
  const mask = ctx.createConicGradient(Math.PI / 2 + start * Math.PI / 720, 0, 0);
  const span = (end - start) / 1440;
  mask.addColorStop(0, "transparent");
  mask.addColorStop(span * .22, "white");
  mask.addColorStop(span * .78, "white");
  mask.addColorStop(span, "transparent");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = mask;
  ctx.fillRect(-width / 2, -height / 2, width, height);
  const inner = ctx.createRadialGradient(0, 0, 50, 0, 0, 195);
  inner.addColorStop(0, "transparent");
  inner.addColorStop(1, "white");
  ctx.fillStyle = inner;
  ctx.fillRect(-width / 2, -height / 2, width, height);
  ctx.restore();
  c.drawImage(layer, -width / 2, -height / 2);
}

function paintExtreme(c, {name, style}, width, height, time, glow, dot) {
  let seed = 419;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tau = 2 * Math.PI, w = width / 2, h = height / 2;
  const {sin, cos} = Math;
  function stroke(color, lineWidth) {
    c.strokeStyle = color;
    c.lineWidth = lineWidth;
    c.stroke();
  }
  c.save();
  c.lineCap = "round";
  if (name === "Tornado") {
    glow(0, -h, w * 1.5, "183,208,255", .62);
    const twin = style === 2;
    const [base, spread, taper, sway, twist] = [
      [4, .68, 3, 41, 14], [9, .94, 1.55, 12, 22], [5, .42, 2.3, 18, 18],
      [32, .65, 4, 11, 31], [6, .81, 2.1, 24, 12]
    ][style];
    for (const side of twin ? [-1, 1] : [0]) {
      const axis = f => side * w * .31 + sway * sin(f * 7 + time * .74)
        + (style === 4 ? w * (f - .52) : 0);
      const radius = f => base + w * spread * f ** taper;
      const altitude = f => -169 - f * (h - 124);
      // A soft condensation core under the individual twisted strands.
      for (let k = 0; k < 66; k++) {
        const f = k / 65;
        glow(axis(f), altitude(f), radius(f) * 1.72 + 12, "221,239,255", .15 / (1 + f * 3));
      }
      for (let j = 0; j < 108; j++) {
        const phase = rand() * tau + time * (1 + rand());
        const fraction = .26 + rand() * .74;
        c.beginPath();
        for (let k = 0; k <= 80; k++) {
          const f = k / 80, r = radius(f) * fraction;
          const a = phase + f * twist;
          c.lineTo(axis(f) + r * cos(a), altitude(f) + .17 * r * sin(a));
        }
        stroke(j % 4 ? "#dcefff10" : "#ffffff42", j % 4 ? 4 + rand() * 11 : .9);
      }
    }
  } else if (name === "Cyclone") {
    const {bank, mist, span} = cycloneLayers(style);
    c.rotate(time * .084);
    c.drawImage(bank, -span/2, -span/2, span, span);
    c.rotate(-time * .032);
    c.drawImage(mist, -span/2, -span/2, span, span);
  } else if (name === "Dust storm") {
    const color = "255,177,77";
    for (let i = 0; i < 60; i++) {
      const y = h * (2 * rand() - 1);
      const x = w * (.64 + rand() * .55 + .3 * sin(time * .48 + y / 140));
      glow(x, y, 115 + 155 * rand(), color, .32, c);
    }
    for (let i = 0; i < 950; i++) {
      const x = width * ((rand() + time * (.08 + .12 * rand())) % 1 - .5);
      const y = height * (rand() - .5) + 17 * sin(x / 98 + time);
      dot(x, y, .3 + rand(), "#fff2be88", c);
    }
  } else if (name === "Hail") {
    // Use the same impact locations in every comparison. Smaller, distant
    // pellets fall more slowly and leave fainter, shorter-lived ripples.
    const [size, trail, radius, squash, rings, chips] = [
      [1.1, 3, 9, 1, 1, 0],
      [1.4, 14, 13, .42, 1, 0],
      [1.6, 6, 12, .8, 2, 0],
      [1.4, 8, 10, .55, 1, 5],
      [1.9, 19, 16, .66, 2, 3],
      [1.2, 4, 12, .36, 1, 2]
    ][style];
    const ice = c.createRadialGradient(-.3, -.38, .12, 0, 0, 1);
    ice.addColorStop(0, "#ffffff");
    ice.addColorStop(.52, "#d8f9ff");
    ice.addColorStop(.87, "#86cffaab");
    ice.addColorStop(1, "#d7f9ff40");
    const tail = c.createLinearGradient(0, 0, 1, 0);
    tail.addColorStop(0, "#e4ffffbf");
    tail.addColorStop(1, "#87cfff00");
    c.globalCompositeOperation = "screen";
    for (let i = 0; i < 210; i++) {
      const angle = -Math.PI * (.12 + .76 * rand());
      const depth = .38 + .86 * rand();
      const f = (rand() + time * (.33 + .31 * depth)) % 1;
      const hit = 180 + 16 * rand();
      const distance = Math.min(w / Math.abs(cos(angle)), h / Math.abs(sin(angle))) - hit;
      const r = size * depth;
      c.save();
      c.rotate(angle);
      c.translate(hit, 0);
      if (f < .81) {
        const travel = (1 - f / .81) * distance;
        c.translate(travel, travel * .055 * sin(i));
        c.globalAlpha = Math.min(1, depth) * skyEase(f * 13);
        c.save();
        c.scale(trail * depth, r * .65);
        c.fillStyle = tail;
        c.fillRect(0, -1, 1, 2);
        c.restore();
        c.scale(r * 1.26, r);
        dot(0, 0, 1, ice);
      } else {
        const age = (f - .81) / .19;
        const fade = (1 - age) ** 2 * Math.min(1, depth);
        glow(0, 0, 10 * depth, "168,230,255", .75 * fade);
        for (let j = 0; j < rings; j++) {
          const t = (age - .16 * j) / (1 - .16 * j);
          if (t <= 0) continue;
          const spread = radius * depth * (1 - (1 - t) ** 3);
          c.globalAlpha = (1 - t) ** 2 * Math.min(1, depth);
          c.beginPath();
          c.ellipse(0, 0, spread * squash, spread, 0, style === 5 ? -1.5 : 0, style === 5 ? 1.5 : tau);
          stroke("#c4f5ff", 1.5 - t);
        }
        c.globalAlpha = fade;
        for (let j = 0; j < chips; j++) {
          const bounce = 4 * age * (1 - age) * depth;
          dot(bounce * (4 + 6 * Math.abs(sin(i + j))), (j - (chips - 1) / 2) * age * 9, r * .52, "#e9ffff");
        }
      }
      c.restore();
    }
  }
  c.restore();
}
