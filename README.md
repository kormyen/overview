# Overview

A digital [tellurion](https://en.wikipedia.org/wiki/Tellurion). A 24h clock for seeing what the sky and sea are up to.

[![Overview at 1409 in Auckland, with a shower and a rainbow ahead of the Sun](docs/images/2026-12-20-1409-day.jpg)](https://overview.kor.nz/)

[**Play with it here**](https://overview.kor.nz/)

## Abstract

The goal of this project is to simply, visually and intuitively show celestial movements and how they affect our day-to-day experience on Earth.

> "My desire is to bring astronomical events and objects down into your personal, lived-in space." - [James Turrell](https://www.youtube.com/watch?v=g0g6JFYRKxQ)

Every time you check your watch, you see a reminder that we are space pirate ghosts piloting bones on a living rock spinning around nuclear explosions flying through the universe at 200 km per second.

This is a 24h clock face design that more literally references the origins of how we beings on planets measure time — the rotation of our home planet producing periods of light and dark, in direct view and shade of our home star.

## Time travel

Switch to **Clock** and try dragging the Sun around until it sets. Then go back a few months and see how much earlier it disappears.

- Turn the dial with your finger or mouse. One trip around is one day.
- Drag left or right on the digital time or below it to move through time. In landscape, use that same area in the left column. At either end you can do 30 days a second.
- Scroll over the dial in **Clock** or over the time ruler in **Map**. Use **←** and **→** to go back or forward a day. Use **↑** to go forward a month and **↓** to go back a month.
- Open **Timeline** to jump to a meteor shower, an eclipse or a break in the rain where you might see a rainbow.
- Tap the clock to hide or show the numbers. Double-click it, press **Space** or use **Return to now** to come home.
- Press **Esc** or use the sliders in the top right for **Settings**. Try **Labs** if you don’t feel like waiting for an eclipse.

<p align="center">
  <img src="docs/images/2026-12-20-0835-morning.jpg" width="32%" alt="Morning light and wind at 0835">
  <img src="docs/images/2026-12-20-2032-dusk.jpg" width="32%" alt="Pink clouds and a shower at 2032">
  <img src="docs/images/2026-12-20-2335-night.jpg" width="32%" alt="Moonlight and stars at 2335">
</p>

*Three visits to the same day in Auckland. The screenshots use simulated weather.*

## Reading the clock

Overview opens in **Clock** and remembers your last view. Switch to **Map** and drag the north-up globe to explore daylight and twilight. Pinch or scroll to zoom. The time follows local time zones as you drag, using offline time zone boundaries. Offshore, Map uses [Natural Earth](https://www.naturalearthdata.com/) time zone bands. Within approximately 200 nautical miles of a civil time zone boundary, Map follows the nearest coastal region with the same standard offset, including its daylight saving rules. This is a display convention. You can select a different time zone in Settings.

Choose **Settings → Quality** to change how the sky moves. **Automatic** adjusts effects to maintain the frame rate and restores them when performance improves. **High** runs the full simulation. **Medium** animates cached weather layers at up to 30 frames per second. **Low** shows a still image that updates with the time and forecast. The clock and controls stay interactive. Device motion preferences still apply.

The sky follows the Sun’s height at the centre of the globe as you drag. Map keeps the UV reading without the coloured glow.

The Map Moon follows its real direction from the centre of Earth at the selected time. Its orbit is compressed to 1.25 Earth radii. At default zoom, the Moon beside Earth is about 15% of Earth's diameter. The same sunlight illuminates both spheres. Switch to Clock for the lunar phase seen from Earth.

Both views show forecast readings. Only Clock draws weather effects such as clouds, rainbows and wind ribbons. Map rotates the stars and Milky Way with the globe. As you move through time, the blur follows the Sun’s path and grows stronger with speed.

Switch to **Clock** to see the 24-hour dial. Noon is at the top and midnight is at the bottom. The Sun or Moon tells you the time.

- **Gold** shows how much daylight you get. **Pale blue** shows when the Moon is up. The dots mark where each rises and sets.
- **Wind** ribbons point downwind. Longer ones mean more wind. Rain, snow, fog and lightning show the next 24 hours from the time on the clock, including forecasts after midnight.
- **Sea** in Clock glows brightest at high tide and fades at low tide. If only wave data is available, the brighter bits show bigger waves. In Map the blue outline is decorative and stays visible while you move.

The little numbers beside UV, temperature, rain and visibility are the day’s high and low. Wind gets gusts and direction. Sea gets wave height (∼) and water temperature.

## Where am I?

The clock starts in central Auckland. No account or API key needed. Drag the globe or search for a city in **Settings → Weather and location**. Selecting a city centres the globe on it in Map view and updates the local time in either view. City searches go to Open-Meteo. Once the globe settles, Open-Meteo receives the selected coordinates rounded to two decimal places. You can disable **Forecasts for custom coordinates** in Settings. Choosing a city or dragging the globe turns off automatic browser location.

Map shows a dash while moving or when data is unavailable. It reuses forecasts for recently visited places, refreshes them hourly and stops using them after three hours. Clock can show sample weather labelled **Simulated**.

**Sea** estimates height above chart datum (CD) in central Auckland. Elsewhere it shows height relative to mean sea level (MSL) unless you enter your port’s offset. Don’t use it for navigation.

## Docs

[To do](DO.md) · [Ideas](IDEAS.md) · [Research and data sources](RESEARCH.md)

## Run locally

Serve the repository root over HTTP. There is no build step.

```
python3 -m http.server 8000
```

Then open [http://localhost:8000/](http://localhost:8000/).

## Testing

```
node --test tests/*.cjs
```

## Licence

I’ve shared the source so you can see how I made the clock. If you’d like to reuse my work, please ask me first. [All rights reserved](LICENSE).

Third-party code and data keep their own licences. See the [SunCalc licence](js/lib/suncalc.LICENSE) and [data sources](RESEARCH.md).

Time zone boundaries adapted from [Timezone Boundary Builder 2026f](https://github.com/evansiroky/timezone-boundary-builder/releases/tag/2026f), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [simplified database](js/data/earth/timezones.js) uses [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See the [build script](scripts/build-timezones.cjs) to reproduce it.

Star data adapted from [HYG v4.1 by David Nash, Astronexus](https://github.com/astronexus/HYG-Database/tree/main/hyg/CURRENT). The original and adapted data use [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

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

#### 4.0 &mdash; Weather &mdash; 2026-12-21

[![Overview at 1409 in Auckland, with a shower and a rainbow ahead of the Sun](docs/images/2026-12-20-1409-day.jpg)](https://overview.kor.nz/)

- Show hourly wind, rain, clouds and tides on the clock.
- Add moonrise, moonset, local stars and moonlit clouds.
- Show the forecast and daily highs and lows. Label simulated weather.
- Turn the dial or drag the slider to time travel.
- Jump to eclipses, meteor showers and possible rainbows in the timeline.

#### 3.3 &mdash; Interaction

- Touch and mouse time travel, temporary readout, return to now, responsive settings and a triangular time hand.
- Height-based tide curve, current level and next high and low tides.

#### 3.2 &mdash; Rendering

- Animate during interaction and update once per second while idle. Reuse the canvas, calendar, solar events and tide data.

#### 3.1 &mdash; Accuracy

- Correct daylight saving, sunlight orientation, tide timestamps, forecast expiry and location changes.

#### 3.0 &mdash; Tide &mdash; 2026-01-23

![Tide, January 2026](docs/images/2026-01-23-2334.jpg)

- Add: new design.
- Add: tide.
- Add: improved moon rendering.
- Add: settings (press ESC).

#### 2.1 &mdash; Fixes &mdash; 2023-07-28

- Fix: visual glitch in middle of moon due to scaling half, seen when moon halves align horizontally or vertically to screen - fixed by overdrawing arc on specific layers.
- Fix: distracting glitchy dithery look on moon when close to zero/new moon - fixed by introducing epsilon threshold.

#### 2.0 &mdash; Intent &mdash; 2023-07-26

![Intent, July 2023](docs/images/2023-07-26-1750.jpg)

Originally intended basic display achieved.

- Add: improved moon visual showing moon phase.
- Add: day of week display on sun graduations via saturday and sunday being lighter color.
- Add: sunlight markers like https://daylight.website/ with https://github.com/mourner/suncalc.
- Add: geolocation access for sunlight calculations.
- Fix: first day of month extended line section on sat/sun is not highlighted for weekend day - fixed calc sat sun for month line.
- Fix: line thickness should not appear thicker on smaller resolutions - fixed by scaling line thickness to intended screen size.

#### 1.1 &mdash; Fixes &mdash; 2023-07-08

- Add: mobile input handling.
- Add: responsive width/height handling.
- Fix: on a high dpi laptop's low dpi external monitor the high dpi scale was used.

#### 1.0 &mdash; MVP &mdash; 2023-07-06

![The first clock, July 2023](docs/images/2023-07-06-0042.jpg)

Core functionality, basic line display.

- Add: basic functionality with simple display features.
- Add: square day time marker.
- Add: circle earth with day time graduation lines.
- Add: circle moon with age displayed by orbit position.
- Add: graduation lines as sun light for date.
