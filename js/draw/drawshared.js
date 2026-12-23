// Quarter-hour ticks stay visible in the current, sunrise and sunset hours.
function visibleHourMark(quarter, currentHour, distance, solarHour, minimal) {
    if (!minimal || solarHour) return true;
    return quarter % 4 ? Math.floor(quarter / 4) === currentHour : distance <= 2.55;
}

function DrawShared()
{
    this.size = null;

    // Map mode turns the year ring with the globe. Clock mode keeps noon at the top.
    this.angle = (rotation, fraction) => {
        const turn = typeof readViewMode === "function" && readViewMode() === "map" ? 180 : 90;
        return (fraction * 360 - rotation - turn) * Math.PI / 180;
    };

    this.calcOrbitLocation = (x, y, degrees, radius) => {
        const angle = this.angle(degrees, 0);
        return {x: x + this.size.height * radius * Math.cos(angle),
                y: y + this.size.height * radius * Math.sin(angle)};
    };

    this.applyGraduationShadow = function(context)
    {
        context.shadowColor = "#152738";
        context.shadowBlur = 4;
    };

    this.drawCircGraduation = function(context, x, y, degrees, radius, lineLength, lineWidth, lineColor)
    {
        context.lineWidth = lineWidth;
        context.strokeStyle = lineColor;
        let outer = this.calcOrbitLocation(x, y, degrees, radius);
        let inner = this.calcOrbitLocation(x, y, degrees, radius - lineLength);
        context.beginPath();
        context.moveTo(outer.x, outer.y);
        context.lineTo(inner.x, inner.y);
        context.stroke();
    }

    this.setSize = function(size)
    {
        this.size = size;
    }
}
