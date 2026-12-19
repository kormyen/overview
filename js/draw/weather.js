"use strict";

// The dial has a radius of 165 design units. Extend the weather to the actual
// edges of a rectangular screen, and fade it independently of the clock rim.
function weatherCanvas(width, height, a, layers, kind, rotation) {
  const layer = document.createElement("canvas"),
    scale = Math.min(1.8, 1800 / Math.max(width, height));
  layer.width = Math.round(width * scale);
  layer.height = Math.round(height * scale);
  const c = layer.getContext("2d"),
    pi = Math.PI;
  c.setTransform(scale, 0, 0, scale, layer.width / 2, layer.height / 2);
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

  let seed = 37;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  function edgeR(u) {
    return Math.min(width / Math.abs(Math.cos(u)), height / Math.abs(Math.sin(u))) / 2;
  }
  function bank(mid, w, n, storm) {
    for (let j = 0; j < n; j++) {
      let v = rand() * 2 - 1,
        u = a(mid + v * w),
        k = 1 - v * v,
        r = Math.min(
          edgeR(u) + 15,
          157 + 21 * Math.sin(9 * u) + 12 * Math.sin(18 * u) + rand() * (edgeR(u) - 120)
        ),
        size = 9 + k * (15 + rand() * 34);
      let x = r * Math.cos(u),
        y = r * Math.sin(u);
      c.save();
      c.translate(x, y);
      c.rotate(u);
      c.scale(1.05, 1.35);
      const rgb = storm ? "97,96,160" : "185,212,239";
      glow(0, 0, size * 1.55, rgb, k * 0.17);
      glow(size * 0.3, -size * 0.22, size * 0.95, rgb, k * 0.05);
      c.restore();
    }
  }

  for (const [begin, end, amount, storm] of layers.clouds) {
    bank((begin + end) / 2, (end - begin) / 2, Math.ceil(amount * (end - begin) * 0.62), storm);
  }
  // Soften the overlapping cloud gradients before adding sharp rain and lightning.
  if (layers.clouds.length && "filter" in c) {
    c.save();
    c.resetTransform();
    c.filter = "blur(" + 4 * scale + "px)";
    c.globalCompositeOperation = "copy";
    c.drawImage(layer, 0, 0);
    c.restore();
  }
  for (const [lo, end, amount] of layers.rain) {
    const span = end - lo;
    let f = Math.min(1, Math.log1p(amount) / Math.log(21)),
      count = Math.ceil(((2 + Math.round(24 * f)) * span) / 60);
    for (let j = 0; j < count; j++) {
      let u = a(lo + (span * (j + 0.08 + 0.84 * rand())) / count),
        r = 177 + (edgeR(u) - 196) * (0.05 + 0.92 * rand());
      c.save();
      c.rotate(u);
      c.translate(r, 0);
      c.rotate(-0.31 + 0.12 * rand());
      let depth = rand();
      c.globalAlpha = 0.59 + 0.41 * depth;
      let b = (1.85 + 0.9 * f) * (0.6 + 0.52 * depth),
        l = b * (3 + f * rand() * 4.5);
      let g = c.createLinearGradient(-b, 0, l, 0);
      g.addColorStop(0, "#d1f0ff");
      g.addColorStop(0.34, "#91ccff");
      g.addColorStop(1, "rgba(99,174,255,.14)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(l, 0);
      c.bezierCurveTo(l * 0.6, b * 0.18, b * 0.8, b, 0, b);
      c.arc(0, 0, b, pi / 2, pi * 1.5);
      c.bezierCurveTo(b * 0.8, -b, l * 0.6, -b * 0.18, l, 0);
      c.fill();
      c.restore();
    }
  }

  for (const [start, end] of layers.storms)
    for (let m of [start, end]) {
      c.save();
      c.rotate(a(m));
      c.translate(204, 0);
      let L = Math.min(80, (edgeR(a(m)) - 204) * 0.74);
      glow(L * 0.55, 0, 42, "132,101,245", 0.76);
      c.scale(1, m === start ? 1 : -1);
      c.lineJoin = "round";
      c.lineCap = "round";
      function bolt(pts, w) {
        for (let [weight, col] of [
          [w * 4, "#9265ff44"],
          [w * 1.8, "#cdadff88"],
          [w, "#fff9ff"]
        ]) {
          c.beginPath();
          pts.forEach(([x, y]) => c.lineTo(x * L, y));
          c.strokeStyle = col;
          c.lineWidth = weight;
          c.shadowColor = "#8654ff";
          c.shadowBlur = w * 4;
          c.stroke();
        }
      }
      bolt(
        [
          [0.58, 3],
          [0.52, 9],
          [0.41, 11],
          [0.37, 16],
          [0.27, 18]
        ],
        0.68
      );
      bolt(
        [
          [0.31, 1],
          [0.28, -4],
          [0.17, -7],
          [0.12, -12]
        ],
        0.53
      );
      bolt(
        m === start
          ? [
              [1, -6],
              [0.86, -2],
              [0.81, -4],
              [0.68, 1],
              [0.59, 0],
              [0.55, 4],
              [0.41, 1],
              [0.35, 3],
              [0.31, 1],
              [0.19, 4],
              [0, 0]
            ]
          : [
              [1, 7],
              [0.87, 3],
              [0.81, 5],
              [0.58, 3],
              [0.53, -1],
              [0.42, 0],
              [0.38, -2],
              [0.31, 1],
              [0.12, -2],
              [0, 0]
            ],
        1.72
      );
      c.restore();
    }

  for (const [begin, end, amount] of layers.snow) {
    const mid = (begin + end) / 2,
      w = (end - begin) / 2;
    bank(mid, w, Math.ceil(0.8 * w));
    for (let j = 0; j < w * Math.min(2, amount + 0.4); j++) {
      let v = rand() * 2 - 1,
        u = a(mid + v * w),
        r = 157 + rand() * (edgeR(u) - 157);
      dot(
        r * Math.cos(u),
        r * Math.sin(u),
        0.8 + rand() ** 2 * 3.2,
        "rgba(245,253,255," + (0.32 + 0.67 * rand()) + ")"
      );
    }
  }

  for (const [begin, end] of layers.fog) {
    const span = end - begin;
    for (let j = 0; j < span * 0.55; j++) {
      const u = a(begin + rand() * span);
      c.save();
      c.rotate(u);
      c.translate(134 + rand() * (edgeR(u) - 112), 0);
      c.rotate(-0.5 + rand());
      c.scale(1.45, 0.35 + rand() * 0.65);
      glow(0, 0, 42 + rand() * 76, "216,230,244", 0.08 + 0.15 * rand());
      c.restore();
    }
  }
  for (const minute of layers.rainbows) {
    c.save();
    c.rotate(a(minute));
    c.translate(211, 0);
    c.lineCap = "round";
    c.shadowBlur = 5;
    ["#bc94ff", "#7baaff", "#57e8dc", "#8eed93", "#ffe480", "#ffab70", "#ff7878"].forEach((color, k) => {
      c.strokeStyle = c.shadowColor = color;
      c.lineWidth = 1.8;
      c.globalAlpha = 0.8;
      c.beginPath();
      c.arc(0, 0, 4.3 + 1.55 * k, -1.43, 1.43);
      c.stroke();
    });
    c.restore();
  }

  if (kind === "aurora" || kind === "meteors") {
    c.save();
    c.rotate(rotation);
    c.scale(width / 500, height / 500);
    drawNightEvent(c, kind, glow, dot);
    c.restore();
  }
  // Keep the centre readable, without a hard boundary at the rim.
  const mask = c.createRadialGradient(0, 0, 58, 0, 0, 265);
  for (let i = 0; i <= 16; i++) {
    const f = i / 16;
    mask.addColorStop(f, "rgba(0,0,0," + f * f * (3 - 2 * f) + ")");
  }
  c.globalCompositeOperation = "destination-in";
  c.fillStyle = mask;
  c.fillRect(-width / 2, -height / 2, width, height);
  return layer;
}
function drawNightEvent(c, kind, glow, dot) {
  const pi = Math.PI;
  if (kind === "aurora") {
    let img = c.createImageData(900, 900),
      z = img.data;
    for (let row = 0; row < 900; row++)
      for (let col = 0; col < 900; col++) {
        let x = col / 1.8 - 250,
          y = row / 1.8 - 250,
          r = Math.hypot(x, y);
        if (r < 125 || y < 5) continue;
        let u = Math.atan2(x, y),
          X = x + 0.19 * y + 4 * Math.sin(y * 0.018 + x * 0.01);
        let wave =
          208 + 17 * Math.sin(3 * u + 0.38) + 10 * Math.sin(7 * u + 0.85) + 5 * Math.sin(15 * u + 0.6);
        let d = r - wave,
          env =
            (0.59 + 0.41 * Math.cos(u * 4 + 0.65)) *
            (0.5 + 0.5 * Math.sin(y * 0.012)) *
            Math.max(0, Math.min(1, (y - 15) / 72));
        let streak =
          0.9 +
          0.045 * Math.sin(X * 1.2) +
          0.06 * Math.sin(X * 2.4) +
          0.13 * Math.sin(X * 0.23) +
          0.08 * Math.cos(X * 0.39);
        let curtain = (d) => (d < 0 ? Math.exp((-d * d) / 169) : Math.exp(-d / 43));
        let g = curtain(d) * streak,
          p = curtain(d - 27 - 14 * Math.sin(6 * u)) * 0.72,
          b = curtain(d + 20) * 0.25;
        let j = (row * 900 + col) * 4;
        z[j] = 30 * g + 170 * p;
        z[j + 1] = 252 * g + 40 * p + 170 * b;
        z[j + 2] = 154 * g + 226 * p + 245 * b;
        z[j + 3] = 255 * env * Math.min(1, g + p + b);
      }
    const curtainLayer = document.createElement("canvas");
    curtainLayer.width = curtainLayer.height = 900;
    curtainLayer.getContext("2d").putImageData(img, 0, 0);
    c.drawImage(curtainLayer, -250, -250, 500, 500);
  }
  if (kind === "meteors") {
    c.globalCompositeOperation = "lighter";
    for (let [x, y, l, w] of [
      [-226, 142, 110, 1.18],
      [-150, 224, 98, 0.82],
      [116, 229, 122, 1.36],
      [167, 220, 70, 0.65]
    ]) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.atan2(-200 - y, 750 - x));
      let g = c.createLinearGradient(0, 0, l, 0);
      g.addColorStop(0, "#fff8e6");
      g.addColorStop(0.12, "#c9eaff");
      g.addColorStop(0.5, "rgba(117,191,255,.46)");
      g.addColorStop(1, "rgba(114,164,255,0)");
      c.fillStyle = g;
      c.shadowColor = "#83bfff";
      c.shadowBlur = 7;
      c.beginPath();
      c.moveTo(0, -w);
      c.lineTo(l, 0);
      c.lineTo(0, w);
      c.fill();
      glow(0, 0, 10 * w, "111,182,255", 0.57);
      dot(0, 0, w * 1.25, "#fff7dd");
      c.restore();
    }
  }
}
