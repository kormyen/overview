# Overview

A digital [tellurion](https://en.wikipedia.org/wiki/Tellurion).

<img src='https://raw.githubusercontent.com/kormyen/overview/master/2026-01-23_23-34.jpg'/>

## Demo

[**Live web version here**](https://overview-psi.vercel.app/)

- Drag left or right to travel through time. Hold further from the starting point to move faster.
- Tap or click for the date, time and upcoming tides. Tap the back or forward control to move 24 hours in one second. With reduced motion, the step is immediate. Play advances one day every 12 seconds. Pause stops accelerated playback. Double-click, press Space or choose **Now** to reset.
- Use **Timeline** at the top left to see events for the next five years from the displayed time. Select an event to move to its local time. Short jumps take 0.5 to 1 second. Longer jumps take about one second per year.
- Press Escape or use the top-right button for settings. Choose a time zone to match remote coordinates. The default follows your device.
- Open **Settings → Preview** to try 15 examples. Close Settings to see the full screen. Select **Back to live** to exit.
- Turn off **Weather dial** to use the original clock and its optional **Time Hand**.
- Add a (free) [Stormglass](https://stormglass.io/) API key to enable tide visuals.

## Weather dial

The Sun or the phase of the Moon marks the time on a fixed 24-hour dial. Noon is at the top by default. The gold arc runs from sunrise to sunset. The nearest marks show hours and the smaller marks show quarters of an hour. The default glow is 150%.

Each inner ribbon points downwind. As the clock passes an hour, that ribbon turns and changes length to show the next forecast for that hour. Missing forecasts leave a gap. Longer ribbons indicate stronger winds. Weak winds fade out. All hours use the same wind colour. Tap the dial for wind speed in knots, direction **from** in degrees and hourly rain. More rain gives more drops with a small increase in size. Two lightning bolts mark the first and last boundaries of a forecast storm.

[Open-Meteo](https://open-meteo.com/en/docs) supplies hourly forecasts. The app requests the default Auckland position. For other locations, enable **Forecasts for custom coordinates**. The app rounds coordinates to 0.01° before transmission to Open-Meteo. Turn off **Online forecasts** to stop both weather and aurora requests. These forecasts stay in memory. Outside coverage, the clock omits missing data.

The app checks the global [NOAA aurora forecast](https://www.swpc.noaa.gov/products/aurora-30-minute-forecast) locally. Rainbows appear only in the Rainbow preview. Aurora and the Perseid and Geminid peak periods are indications only. [Astronomy Engine](https://github.com/cosinekitty/astronomy) calculates local solar eclipse contacts and total lunar eclipse times. Samples use illustrative conditions and tides with Auckland Airport wind data from the [IEM archive](https://mesonet.agron.iastate.edu/request/download.phtml).

## Night sky

The clock uses 24-hour time and dates in YYYY MM DD format. Tap to show details. They stay visible during time travel.

The stars and Milky Way stay fixed during playback and time travel. The clock uses the nearest local midnight when the page opens. Changing the location or time zone updates the view. The centre represents the south celestial pole in the southern hemisphere and the north celestial pole elsewhere. Astronomy Engine rotates J2000 star positions into the local sky at that midnight. The faint background continues past the horizon to fill the night side of the display. Only stars above the local horizon have full brightness, halos and constellation guides. The stars and Milky Way fade towards sunrise, sunset and the centre of the dial. The southern view places the zenith towards the top of the screen. Enable **Settings → Constellation guides** for faint lines between stars in the Southern Cross, Pointers, Big Dipper, Cassiopeia, Orion, Scorpius, Northern Cross, Great Square, Teapot and Summer Triangle. Visibility depends on location, time and screen size. Star sizes and colours represent apparent magnitude and colour index. The Milky Way is an illustration along the galactic plane. The map omits individual stellar motion, atmospheric refraction and local light pollution.

The [star data](js/data/stars/catalog.js) are adapted from [HYG v4.1 by David Nash, Astronexus](https://github.com/astronexus/HYG-Database/tree/main/hyg/CURRENT) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The adapted data use the same licence. The catalogue contains 8,920 stars down to magnitude 6.5. Coordinates, magnitudes and colour indices are rounded.

## Tides

The weather dial shows the tide outside the clock. The line fades out in the bottom 30% of the tide range. On the original clock, the tide dot shows the interpolated height between Stormglass extremes. The outline blends adjacent days opposite the marker to close the curve. A dashed outline and times marked with ≈ indicate estimates outside forecast coverage, based on average intervals and heights for up to a year either side. These are illustrative and unsuitable for navigation. Stormglass keys and tide forecasts are saved in this browser.

## Tests

Run `node --test tests/*.cjs` with Node.js 22 or newer. Tests use simulated tide data and require no API key.

## Abstract

The goal of this project is to simply, visually and intuitively show cestial movements and how they affect our day to day experience on Earth.

> "My desire is to bring astronomical events and objects down into your personal, lived-in space." - [James Turrell](https://www.youtube.com/watch?v=g0g6JFYRKxQ)

Every time you check your watch; you see a reminder that we are space pirate ghosts piloting bones on a living rock spinning around nuclear explosions flying through the universe at 200 km per second.

This is a 24h clock face design that more literally references the origins of how we beings on planets measure time - the rotation of our home planet producing periods of light and dark in direct view and shade of our home star.

## Docs

- [Do](DO.md)
- [Ideas](IDEAS.md)

## Reference

- [Astronomy lib comparison](https://tealdulcet.com/weather/)
- [Bartosz Ciechanowski: Moon (interactive article)](https://ciechanow.ski/moon/)

## Inspiration

- [daylight.website by Alex Burner](https://daylight.website/)
- [Neuoire's Arvelie](https://wiki.xxiivv.com/site/time.html)
- [James Turrell's Roden Crater](https://www.youtube.com/watch?v=g0g6JFYRKxQ)

> The overview effect is a cognitive shift reported by some astronauts while viewing the Earth from space with... unexpected and even overwhelming emotion, and an increased sense of connection to other people and the Earth as a whole. The effect can cause changes in the observer’s self concept and value system, and can be transformative.
> Source: [Wikipedia: Overview Effect](https://en.wikipedia.org/wiki/Overview_effect)

## Changelog

#### 3.3 &mdash; Interaction

- Touch and mouse time travel, temporary readout, return to now, responsive settings and a triangular time hand.
- Height-based tide curve, current level and next high and low tides.

#### 3.2 &mdash; Rendering

- Animate during interaction and update once per second while idle. Reuse the canvas, calendar, solar events and tide data.

#### 3.1 &mdash; Accuracy

- Correct daylight saving, sunlight orientation, tide timestamps, forecast expiry and location changes.

#### 3.0 &mdash; Tide 2026-01-23

<img src='https://raw.githubusercontent.com/kormyen/overview/master/2026-01-23_23-34.jpg'/>

- Add: new design.
- Add: tide.
- Add: improved moon rendering.
- Add: settings (press ESC).

#### 2.1 &mdash; Fixes 2023-07-28

- Fix: visual glitch in middle of moon due to scaling half, seen when moon halves align horizontally or vertically to screen - fixed by over drawing arc on specfic layers.
- Fix: distracting glitchy dithery look on moon when close to zero/new moon - fixed by introduing epsilon threshold.

#### 2.0 &mdash; Intent 2023-07-26

<img src='https://raw.githubusercontent.com/kormyen/overview/master/2023-07-26_17-50.jpg'/>

Originally intended basic display achieved.

- Add: improved moon visual showing moon phase.
- Add: day of week display on sun graduations via saturday and sunday being lighter color.
- Add: sunlight markers like https://daylight.website/ with https://github.com/mourner/suncalc.
- Add: geolocation access for sunlight calculations.
- Fix: first day of month extended line section on sat/sun is not highlighted for weekend day - fixed calc sat sun for month line.
- Fix: line thickness should not appear thicker on smaller resolutions - fixed by scaling line thickness to intended screen size.

#### 1.1 &mdash; Fixes 2023-07-08

- Add: mobile input handling.
- Add: responsive width/height handling.
- Fix: on a high dpi laptop's low dpi external monitor the high dpi scale was used.

#### 1.0 &mdash; MVP 2023-07-06 

<img src='https://raw.githubusercontent.com/kormyen/overview/master/2023-07-06_00-42.jpg'/>

Core functionality, basic line display.

- Add: basic functionality with simple display features;
- Add: square day time marker.
- Add: circle earth with day time graduation lines.
- Add: circle moon with age displayed by orbit position.
- Add: graduation lines as sun light for date.