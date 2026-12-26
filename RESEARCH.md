# RESEARCH

These are the bits behind the [live clock](https://overview.kor.nz/).

## Sun, Moon and stars

- [SunCalc](https://github.com/mourner/suncalc) gives us sunrise, sunset, twilight, moonrise, moonset and the phase of the Moon.
- The centre globe uses [Natural Earth](https://www.naturalearthdata.com/) 50m land coastlines, which are in the public domain. Twilight bands follow solar elevation at −0.833°, −6°, −12° and −18°.
- [Astronomy Engine](https://github.com/cosinekitty/astronomy) by Don Cross calculates eclipse times and helps work out which stars and meteor showers you can see from your part of the planet.
- The star map uses 8,920 stars from [HYG v4.1 by David Nash, Astronexus](https://github.com/astronexus/HYG-Database/tree/main/hyg/CURRENT). We rounded the positions, magnitudes and colour indices. The original and adapted data use [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Clock uses the nearest local midnight when you open the app. Map uses the instant you opened it and follows the selected latitude and longitude as you move. Crossing a time zone leaves the stars and Milky Way in place. Both views keep their star positions fixed during time travel.

The timeline looks 20 years ahead for eclipses and meteor showers. For the Perseids and Geminids we start with their usual peak dates and look for a dark hour when the point they appear to come from is high in your sky.

## Weather

[Open-Meteo](https://open-meteo.com/en/docs) supplies hourly forecasts. We use wind, gusts, temperature, UV, visibility, precipitation and cloud cover at different heights. The forecast gives us the amount of cloud. The clock draws the shapes and lights them with the Sun and Moon.

**Will there be a rainbow?** Look for rain with the Sun above the horizon but below 42°. Check how much direct sunlight gets through and whether the shower clears in the next two hours. Pick the brightest hour in each run of possible rainbows. It’s a guess. You still need the rain in front of you and the Sun behind you.

For auroras the clock downloads the [NOAA Space Weather Prediction Center forecast](https://www.swpc.noaa.gov/products/aurora-30-minute-forecast) and checks your location on your device.

The clock rounds coordinates to two decimal places for Open-Meteo. It can use a saved forecast for up to three hours. Beyond coverage Map shows dashes and Clock simulates weather. The Auckland demo uses weather and waves from 20 December 2026. Some examples use Auckland Airport wind data from the [IEM archive](https://mesonet.agron.iastate.edu/request/download.phtml). Simulated weather never creates timeline events.

## Sea

[Open-Meteo Marine](https://open-meteo.com/en/docs/marine-weather-api) supplies significant wave height, sea surface temperature and modelled sea level. The sea level includes tides and other changes, including the effect of air pressure.

**Why can the tide be negative?** It depends where you put zero. Open-Meteo uses global mean sea level. A nautical chart uses a local reference called chart datum.

For central Auckland, [LINZ](https://www.linz.govt.nz/guidance/marine-information/tide-prediction-guidance/standard-port-tidal-levels) puts local mean sea level 1.94 m above chart datum. The clock adds 1.94 m to the forecast level. A reading of −1.0 m becomes about 0.9 m above chart datum. Global and local mean sea level can differ, so this is approximate.

For another port, enter its mean sea level above chart datum in **Weather and location**. Otherwise the display stays relative to mean sea level. The ring uses relative heights, so changing the reference doesn’t change when it lights up.

An optional [Stormglass](https://stormglass.io/global-tide-api/) key gives local high and low tide times and heights. The clock estimates the heights between them using a cosine curve. The browser stores the key and forecast on your device.

**These heights are estimates. They don’t tell you how much water is under your boat. Don’t use them for navigation.**

## Other things I looked at

- Sun and Moon calculations — [MeeusJs](https://github.com/Fabiz/MeeusJs), [Astronomia](https://github.com/commenthol/astronomia), [sun-js](https://github.com/Triggertrap/sun-js), [moon.js](https://tealdulcet.com/weather/moon.js) and [riseset.js](https://tealdulcet.com/weather/riseset.js).
- Local tide calculations — [xtwsd](https://github.com/joelkoz/xtwsd) and [tide-predictor](https://github.com/neaps/tide-predictor). The tricky bit was finding the harmonic data for each port.
- Other tide services — [Marea](https://api.marea.ooo/), [WorldTides](https://www.worldtides.info/apidocs), [QWeather](https://dev.qweather.com/en/docs/api/ocean/tide/), [NIWA](https://developer.niwa.co.nz/docs/tide-api/latest/overview) and [Norway’s tide API](https://api.sehavniva.no/tideapi_en.html).
