function DrawSun(drawShared, radius, lineWidth, lineLengthLarge, lineLengthMedium, lineLengthSmall)
{   
    this.drawShared = drawShared;
    this.lineWidth = lineWidth;

    const SUN_SIZE = radius;
    const LINE_LENGTH_LARGE = lineLengthLarge;
    const LINE_LENGTH_MEDIUM = lineLengthMedium;
    const LINE_LENGTH_SMALL = lineLengthSmall;

    this.setLineWidth = function(lineWidth)
    {
        this.lineWidth = lineWidth;
    }

    this.display = function(context, cx, cy, timeData)
    {
        context.save();
        this.drawShared.applyGraduationShadow(context);
        let currentDayInCurrentMonth = 1;
        let currentMonth = 0;

        for (let i = 0; i < timeData.currentYearsTotalDays; i++)
        {
            let dayDivideByFive = currentDayInCurrentMonth % 5 === 0;
            let dayDivideByTen = currentDayInCurrentMonth % 10 === 0;
            let dayLineLength = LINE_LENGTH_SMALL;
            if (currentDayInCurrentMonth > 0)
            {
                if (dayDivideByFive)
                {
                    dayLineLength = LINE_LENGTH_MEDIUM;
                }
                if (dayDivideByTen)
                {
                    dayLineLength = LINE_LENGTH_LARGE;
                }
            }
            let degrees = 360 - ((i / timeData.currentYearsTotalDays) * 360);

            const inMonth = timeData.currentMonth === currentMonth;
            const first = currentDayInCurrentMonth === 1;
            if (inMonth || first)
            {
                const color = timeData.currentDaysIntoYear === i + 1 ? "#fff5db"
                    : inMonth && this.checkIfWeekend(timeData, i + 1) ? "rgba(249,250,251,.78)"
                    : "rgba(249,250,251,.38)";
                if (inMonth)
                    this.drawShared.drawCircGraduation(context, cx, cy, degrees, SUN_SIZE, dayLineLength, this.lineWidth, color);
                if (first)
                    this.drawShared.drawCircGraduation(context, cx, cy, degrees, SUN_SIZE + dayLineLength, dayLineLength, this.lineWidth, color);
            }

            currentDayInCurrentMonth++;
            if (currentDayInCurrentMonth > timeData.currentYearsDaysPerMonth[currentMonth])
            {
                currentMonth++;
                currentDayInCurrentMonth = 1;
            }
        }
        context.restore();
    }

    this.checkIfWeekend = function(timeData, dayOfYear)
    {
        let dateOfYear = this.dateFromDay(timeData.currentYear, dayOfYear);
        let dayOfWeek = dateOfYear.getDay();

        if (dayOfWeek == 0 || dayOfWeek == 6)
        {
            return true;
        }
        else
        {
            return false;
        }
    }

    this.dateFromDay = function(year, day)
    {
        var date = new Date(year, 0); // initialize a date in `year-01-01`
        return new Date(date.setDate(day)); // add the number of days
    }
}