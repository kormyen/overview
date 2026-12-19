function DrawTide(shared) {
  this.display = (ctx, x, y, time, series, rotation, low, high) => {
    const now = +time.currentDate;
    const radius = height => shared.size.height *
      (low + (high - low) * (height - series.min) / (series.max - series.min || 1));
    const angle = shared.angle(rotation, time.currentDayPercentage);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // Blend adjacent revolutions so the curve joins smoothly at the current time.
    const minute = Math.floor(now / 60000);
    if (this.series !== series || this.minute !== minute || this.size !== shared.size.height) {
      this.path = new Path2D();
      for (let i = 0; i <= 240; i++) {
        const f = i / 240;
        const t = now + DAY_MS * f;
        // Preserve the nearest eight hours on each side of the marker.
        const blend = (1 - Math.cos(Math.max(0, Math.min(1, 3 * f - 1)) * Math.PI)) / 2;
        const r = radius(series.height(t) * (1 - blend) + series.height(t - DAY_MS) * blend);
        const a = f * 2 * Math.PI;
        this.path.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      this.path.closePath();
      this.series = series;
      this.minute = minute;
      this.size = shared.size.height;
    }
    ctx.fillStyle = settings.colorTertiary;
    ctx.fill(this.path);
    ctx.strokeStyle = settings.colorSecondary;
    ctx.lineWidth = 1;
    if (series.estimated(now)) ctx.setLineDash([3, 6]);
    ctx.stroke(this.path);
    ctx.beginPath();
    ctx.arc(radius(series.height(now)), 0, Math.max(2.5, shared.size.height * .004), 0, Math.PI * 2);
    ctx.fillStyle = settings.colorPrimary;
    ctx.fill();
    ctx.restore();
  };
}
