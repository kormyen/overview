# Overview

Overview is a 24-hour weather clock. Serve the repository root over HTTP.
There is no build step. Run `node --test tests/*.cjs` after changes.

## Web app

- `index.html` contains the controls, styles and ordered script tags. The scripts share a browser scope. Load dependencies before their first use.
- `js/overview.js` manages the canvas, responsive layout and frame loop.
- `js/input.js` handles gestures, keyboard controls and the timeline. `js/playback.js` calculates time jumps and swipe speed.
- `js/readout.js` formats the selected time and weather. `js/rolling.js` animates the digits.
- `js/data/` calculates local time, astronomical events, forecasts and tides. Use the selected time zone for calendar calculations.
- `js/draw/sky.js` composes the dial. Keep individual effects in their own files under `js/draw/`. Keep canvas coordinates separate from device pixels.
- The dial is rotated 90° counter-clockwise: noon is on the left and midnight is on the right. The centre globe stays north-up.
- `js/settings/` manages preferences. Keep API keys and personal coordinates out of source, fixtures and screenshots.

## Checks

Test portrait and landscape layouts with the controls visible and hidden.
Check time travel in both directions and the return to the current time.
Keep simulated weather clearly labelled. Preserve the distinction between
chart datum and mean sea level.

Keep generated previews in `output/`. Put images intended for the README
in `docs/images/`. Track new runtime files before deployment. The deployment
script copies only tracked files from `index.html`, `js/` and `asset/`.
