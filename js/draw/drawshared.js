// Quarter-hour ticks stay visible in the current, sunrise and sunset hours.
function visibleHourMark(quarter, currentHour, distance, solarHour, minimal) {
    if (!minimal || solarHour) return true;
    return quarter % 4 ? Math.floor(quarter / 4) === currentHour : distance <= 2.55;
}

function DrawShared()
{
    this.size = null;

    this.angle = (rotation, fraction) => (fraction * 360 - rotation - 90) * Math.PI / 180;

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

    this.drawCircle = function(context, x, y, radius, lineWidth, lineColor)
    {
        context.lineWidth = lineWidth;
        context.strokeStyle = lineColor;
        context.beginPath();
        context.arc(x, y, radius * this.size.height, 0, Math.PI * 2);
        context.stroke();
    }

    this.setSize = function(size)
    {
        this.size = size;
    }

    // Source: https://codepen.io/chambaz/pen/EyNeNw
	this.hexMix = function(colorFrom, colorTo, ratio)
	{
		colorFrom = colorFrom.slice(1);
		colorTo = colorTo.slice(1);

		const hex = function(x)
		{
			x = x.toString(16);
			return (x.length == 1) ? '0' + x : x;
		};
	
		let r = Math.ceil(parseInt(colorTo.substring(0, 2), 16) * ratio + parseInt(colorFrom.substring(0, 2), 16) * (1 - ratio)),
			g = Math.ceil(parseInt(colorTo.substring(2, 4), 16) * ratio + parseInt(colorFrom.substring(2, 4), 16) * (1 - ratio)),
			b = Math.ceil(parseInt(colorTo.substring(4, 6), 16) * ratio + parseInt(colorFrom.substring(4, 6), 16) * (1 - ratio));
	
		return '#' + hex(r) + hex(g) + hex(b);
	}
}