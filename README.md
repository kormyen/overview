# Overview

A 24-hour weather clock and digital [tellurion](https://en.wikipedia.org/wiki/Tellurion). Follow the Sun and Moon, wind, rain and tides on one dial.

[![Overview with a golden Sun, white clouds, light rain and a rainbow](asset/share/overview.jpg)](https://overview.kor.nz/)

[**Open the clock**](https://overview.kor.nz/)

## Get started

The clock starts with central Auckland weather and Auckland time. You can explore it without an API key. Open **Settings → Weather and location** to use your location or enter coordinates. Select the matching time zone and enable **Forecasts for custom coordinates** for local forecasts. Select **Device time** to follow your device.

- **Tap the dial** to hide or show the time, date, readings and controls. The time uses four digits, so 1430 means 14:30. The date uses YYYY MM DD. Readings stay visible during a drag if you had them open.
- **Turn the dial** clockwise to move forward or anticlockwise to go back. One turn moves 24 hours. Release to stop.
- **Drag below the dial** to move faster. Drag right to advance or left to rewind. Drag farther to increase speed. Near either end of the ruler, the clock advances or rewinds up to 30 days per second. The ruler below the date lights up in the direction of travel. Release to slow down or touch again to stop.
- **Scroll** down or right to advance time, or up or left to rewind. Left and Right move one day. Up and Down move forward and back one calendar month.
- **Back and Forward** move 24 hours in one second. With reduced motion, the change is immediate. Use **Return to now**, double-click the dial or press Space to reset.
- **Timeline** shows sky events for the next five years from the displayed time. Weather events appear within the forecast period. Select an event to move the clock to its local time.
- **Settings** opens from the upper right or with Escape. Open **Labs** to try cloud styles, sky events and extreme weather. Turn the preview dial without changing the live clock. Select **Return to clock** to exit. These examples are illustrations only.

## Read the forecast

| Reading | Main value | Small values |
| --- | --- | --- |
| Wind | Speed in knots | Gust speed and direction the wind comes from |
| UV | Current UV index | Daily high and low |
| Temp | Temperature in °C | Daily high and low |
| Rain | Rain rate in mm/h | Daily high and low |
| Vis | Forecast visibility in kilometres | Daily high and low |
| Sea | Tide height or modelled sea level in metres | Significant wave height in metres (∼) and sea surface temperature in °C |

A dash indicates missing data. Turn off **Show high and low temperatures** to keep only the current temperature. Add a [Stormglass](https://stormglass.io/) key in **Weather and location** for local tide heights and the next high and low tide times.

The **Simulated** button appears only when the clock shows example data or extends an earlier forecast. Tap it to open **Weather and location**, or drag across it to reveal the ruler. During daylight, the simulation shows a shower and a rainbow. Simulated weather never creates timeline events.

## Display settings

- **Minimal hour marks** shows nearby hours and quarter hours around the current time, sunrise and sunset. Turn it off to show all 96 marks.
- **Monochrome** shows either clock in shades of grey.
- Turn off **Weather dial** to use the original clock and its optional **Time Hand**.
- Open **Data sources and licences** for providers, credits and technical notes.

## Weather dial

**Constant animation** is the first setting and is on by default. Cumulus billows upward, gaps open in broken cloud, high cloud streams across the sky and storm fronts roll. The forecast hours stay fixed as the cloud shapes change. Fog drifts, rain and snow fall within their forecast hours, and lightning flashes within the storm hours. Meteors continue to cross the night sky. Light varies on the Sun, Moon, stars, aurora and rainbows. These effects illustrate conditions and do not change the forecast or advance the clock. Turn the setting off to stop continuous motion. The device’s reduced motion preference also stops these effects.

The Sun or the phase of the Moon marks the time on a fixed 24-hour dial. Noon is at the top by default. The gold arc runs from sunrise to sunset. The nearest marks show hours and the smaller marks show quarters of an hour. The default glow is 150%.

Each inner ribbon points downwind. As the clock passes an hour, that ribbon turns and changes length to show the next forecast for that hour. Missing forecasts leave a gap. Longer ribbons indicate stronger winds. Weak winds fade out. All hours use the same wind colour. Heavier rain produces more radial glints with longer trails. Most lightning strikes occur near the start and end of a forecast storm. Some strikes occur between them. With animation off, two fixed bolts mark the start and end.

**Water ring** draws a circle outside the hour marks. The ring brightens as the tide rises. If only wave data is available, brightness shows relative wave height. Tap the dial for wave height in metres. Each hour blends into its next forecast over the two hours after the marker passes it. [Open-Meteo Marine](https://open-meteo.com/en/docs/marine-weather-api) supplies hourly significant wave heights. If Stormglass data is unavailable, the line uses modelled sea level to set the brightness. This includes tides and other changes in sea level. It is unsuitable for navigation. The clock omits missing intervals and sea grid points more than 50 km from the selected position. Local conditions can differ from the offshore forecast.

**UV index and glow** adds peach and violet light around the sun. Higher UV values increase the glow. The clock interpolates between hourly means. Both options are on by default. Previews use sample values.

[Open-Meteo](https://open-meteo.com/en/docs) supplies hourly forecasts. The clock uses total, low, middle and high cloud cover to estimate an hourly cloud shape. As the marker moves through an hour, that sector gradually blends into its next forecast. The blend follows the dial in both directions. The clock blends adjacent hours and lights the clouds from the Sun’s position. Clouds darken gradually with the rain rate. Heavy rain and thunderstorms use storm fronts. Above 1 cm/h of snowfall, flakes gradually change to blowing snow. The effect reaches full strength at 3.5 cm/h. These values control the illustration only. When height data is missing, the clock uses total cover. These shapes are illustrations.

The app requests the default Auckland position. For other locations, enable **Forecasts for custom coordinates**. The app rounds coordinates to 0.01° before transmission to Open-Meteo. Turn off **Online forecasts** to stop both weather and aurora requests. This device saves the last successful weather, marine and aurora responses. The clock only restores matching requests. If an update fails, the clock can use saved weather and marine forecasts for up to three hours from the last successful update. It then shows simulated conditions until fresh data arrives. The built-in example uses hourly Open-Meteo weather and wave heights for central Auckland on 20 December 2026. When the marine forecast expires or the clock moves outside its date range, the demo simulates two tide cycles in about 25 hours. The simulated tide is for display only. Do not use it for navigation. Dates beyond weather coverage use a repeated weather profile.

The app checks the global [NOAA aurora forecast](https://www.swpc.noaa.gov/products/aurora-30-minute-forecast) locally. The timeline checks for direct sunlight during rain when the Sun is between 0° and 42° above the horizon. It also checks for showers clearing within two hours. The dial and timeline mark the strongest sunlight in each group of consecutive qualifying hours. The rainbow opens when it appears, brightens during the hour before its forecast time, then folds inward and fades over the next five minutes. Aurora and the Perseid and Geminid peak periods are indications only. [Astronomy Engine](https://github.com/cosinekitty/astronomy) calculates local solar eclipse contacts and total lunar eclipse times. Samples use illustrative conditions and tides with Auckland Airport wind data from the [IEM archive](https://mesonet.agron.iastate.edu/request/download.phtml).

## Night sky

The stars and Milky Way stay fixed during time travel. The clock uses the nearest local midnight when the page opens. Changing the location or time zone updates the view. The centre represents the south celestial pole in the southern hemisphere and the north celestial pole elsewhere. Astronomy Engine rotates J2000 star positions into the local sky at that midnight. The faint background continues past the horizon to fill the night side of the display. Only stars above the local horizon have full brightness and halos. The stars and Milky Way fade towards sunrise, sunset and the centre of the dial. The southern view places the zenith towards the top of the screen. Visibility depends on location, time and screen size. Star sizes and colours represent apparent magnitude and colour index. The Milky Way is an illustration along the galactic plane. The map omits individual stellar motion, atmospheric refraction and local light pollution.

The [star data](js/data/stars/catalog.js) are adapted from [HYG v4.1 by David Nash, Astronexus](https://github.com/astronexus/HYG-Database/tree/main/hyg/CURRENT) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The adapted data use the same licence. The catalogue contains 8,920 stars down to magnitude 6.5. Coordinates, magnitudes and colour indices are rounded.

## Tides

The weather dial shows the tide outside the clock. The line is invisible in the lowest 20% of the height range on the dial. Above that level, it fades in smoothly to 100% opacity at the highest level. Enable **Tide metre marks** in Settings to see the scale. It is off by default. The dashed white circle marks zero at the lowest water level on the dial. Count outward in one-metre steps. The white rings stay faintly visible at low tide and brighten as the level rises. Short arcs between rings mark half metres near high tide when space permits. This scale shows the change in water level, not water depth. On the original clock, the tide dot shows the interpolated height between Stormglass extremes. The outline blends adjacent days opposite the marker to close the curve. A dashed outline and times marked with ≈ indicate estimates outside forecast coverage, based on average intervals and heights for up to a year either side. These are illustrative and unsuitable for navigation. Stormglass keys and tide forecasts are saved in this browser.

## Hosting

Use Cloudflare Wrangler with the account that manages `kor.nz`. On the deployment Mac, run `export XDG_CONFIG_HOME="$HOME/.config/overview-wrangler"` to select the separate Wrangler profile. Run `./scripts/deploy.sh --dry-run` to check the upload. Run `./scripts/deploy.sh` to publish to `overview.kor.nz`. The script copies the working versions of tracked files in `js/` and `asset/` and the root `index.html` into a temporary directory. Tests, design studies and Git history stay local.

## Tests

Run `node --test tests/*.cjs` with Node.js 22 or newer. Tests use simulated tide data and require no API key.

## Abstract

The goal of this project is to simply, visually and intuitively show celestial movements and how they affect our day to day experience on Earth.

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

#### 3.4 &mdash; Weather dial 2026-12-20

- Add a 24-hour dial with a daylight arc, Moon phases, local stars and a sky that changes with sunlight and moonlight.
- Show hourly wind ribbons, clouds, rain, snow and lightning. Combine waves and tides on the outer curve.
- Add temperature, wind, UV, rain and sea readings. Save forecasts on the device and label simulated weather.
- Turn the dial to change time, swipe below it to move faster or select an eclipse, meteor shower or weather event from the timeline.
- Add Labs previews, monochrome mode and a separate Weather and location page.
- Reuse rain and snow particles and adjust rendering detail during fast movement.
- Update the README cover and add social sharing previews.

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