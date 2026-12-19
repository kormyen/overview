function DrawSunlight(shared) {
  this.display = (ctx, x, y, rotation, bands, color, background, radius) => {
    for (const band of bands) {
      if (band.missing && !band.full) continue;
      const start = band.full ? 0 : shared.angle(rotation, band.rise);
      const end = band.full ? Math.PI * 2 : shared.angle(rotation, band.set);
      ctx.beginPath();
      ctx.fillStyle = shared.hexMix(color, background, band.shade);
      ctx.arc(x, y, radius, start, end);
      ctx.closePath();
      ctx.fill();
    }
  };
}
