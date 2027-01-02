"use strict";

// Project westward solar motion onto the north-up globe. The axis in
// the screen plane gives horizontal travel, the facing component spins.
function mapBlurMotion(latitude, radius, sweep) {
  const tilt = latitude * Math.PI / 180;
  return {angle: sweep * Math.sin(tilt), dx: -sweep * radius * Math.cos(tilt)};
}

// Each pass doubles the number of samples. Work on a bounded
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
  this.draw = (c, rate, latitude = null, globeRadius = 0) => {
    const strength = Math.abs(rate);
    if (strength < .01) return;
    const {a, e, f} = c.getTransform();
    // Bound the working area by the screen corners at high zoom.
    const radius = latitude == null ? SKY_SIZE / 2 :
      Math.min(Math.hypot(e, f) / a, globeRadius) / .85;
    const pixels = radius * a;
    source.clearRect(-half, -half, size, size);
    // Exclude the bright sky before shifting samples. Leave one buffer pixel
    // inside the limb so downsampling cannot pull the halo onto the globe.
    if (latitude != null) {
      source.save();
      source.beginPath();
      source.arc(0, 0, Math.max(0, globeRadius * half / radius - 1), 0, Math.PI * 2);
      source.clip();
    }
    source.drawImage(c.canvas, e - pixels, f - pixels, pixels * 2, pixels * 2,
      -half, -half, size, size);
    if (latitude != null) source.restore();
    let src = source, dst = scratch;
    // Limit horizontal streaks to keep the globe recognisable at high zoom.
    const {angle, dx} = latitude == null ? {angle: -rate * 1.58, dx: 0}
      : mapBlurMotion(latitude, Math.min(half, globeRadius * half / radius) * .42, rate * 1.58);
    for (let step = 1; step < 256; step *= 2) {
      dst.clearRect(-half, -half, size, size);
      dst.drawImage(src.canvas, -half, -half);
      dst.save();
      const shift = dx * step / 512;
      if (shift) dst.translate(shift, 0);
      dst.rotate(angle * step / 256);
      if (shift) dst.translate(shift, 0);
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
    if (latitude != null) {
      c.beginPath();
      c.arc(0, 0, globeRadius, 0, Math.PI * 2);
      c.clip();
    }
    c.globalAlpha = .98 * (1 - (1 - strength) ** 3);
    c.drawImage(src.canvas, -radius, -radius, radius * 2, radius * 2);
    c.restore();
  };
}
