"use strict";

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
