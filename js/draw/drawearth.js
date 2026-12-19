function DrawEarth(shared, sunlight, radius, width, large, small, tiny) {
  this.lineWidth = width;
  this.display = (ctx, x, y, time, rotation, bands) => {
    const size = shared.size.height;
    if (settings.sunBands.value) {
      sunlight.display(ctx, x, y, rotation, bands, settings.colorSecondary, settings.colorBackground, radius * size);
    }
    const {rise, set, full} = bands[3];
    const current = Math.floor(time.currentDayPercentage * 96);
    for (let i = 0; i < 96; i++) {
      const hour = Math.floor(i / 4);
      const nearSun = settings.graduationRiseSetDisplay.value &&
        (hour === Math.floor(rise * 24) || hour === Math.ceil(set * 24) - 1);
      if (settings.graduationMinimal.value && i % 4 && hour !== Math.floor(current / 4) && !nearSun) continue;
      const fraction = i / 96;
      const day = full || (rise <= set ? fraction >= rise && fraction < set : fraction >= rise || fraction < set);
      let color = day && settings.graduationSunlight.value ? settings.colorSecondary : settings.colorDark;
      if (settings.graduationHighlight.value && i === current) color = settings.colorPrimary;
      const length = i % 24 === 0 ? large : i % 4 === 0 ? small : tiny;
      shared.drawCircGraduation(ctx, x, y, rotation - fraction * 360, radius + length, length, this.lineWidth, color);
    }
    if (settings.earthOutline.value) shared.drawCircle(ctx, x, y, radius, this.lineWidth, settings.colorPrimary);
    if (settings.timeHand.value) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(shared.angle(rotation, time.currentDayPercentage));
      ctx.translate((radius + large + tiny) * size, 0);
      const r = Math.max(4, .009 * size);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 1.5, -r);
      ctx.lineTo(r * 1.5, r);
      ctx.fillStyle = settings.colorPrimary;
      ctx.fill();
      ctx.restore();
    }
  };
}
