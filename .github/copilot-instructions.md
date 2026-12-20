# Overview Project - AI Coding Agent Instructions

## Project Overview

**Overview** is an interactive 24-hour clock visualization (digital tellurion) that displays celestial movements and their effects on Earth. Users drag horizontally to time-travel and see real-time calculations of sun position, moon phases, tides, and sunlight patterns.

## Architecture Overview

### Data Layer (`js/data/`)
Three wrapper classes abstract calculation libraries:
- **TimeGregorian** (`timegregorian.js`): Gregorian calendar conversions, leap year logic, Julian date calculations. Tracks user-initiated time changes via `changeValue()`.
- **SunCalcWrapper** (`sun/suncalcwrapper.js`): Wraps external SunCalc library for sunrise/sunset, twilight stages, and solar noon calculations based on latitude/longitude and date.
- **StormglassWrapper** (`tide/stormglasswrapper.js`): Fetches tide data from Stormglass API (requires API key in globals).
- **OverviewMoon** (`moon/overviewmoon.js`): Moon phase and illumination calculations.

Data wrappers receive a current date and return calculated results; they don't manage UI state.

### Rendering Layer (`js/draw/`)
Canvas 2D drawing modules using SVG Path2D:
- **DrawShared**: Utility methods for circular graduations (`drawCircGraduation`) and circles (`drawCircle`). All drawing is polar-coordinate based.
- **DrawSun**, **DrawMoon**, **DrawEarth**, **DrawTide**, **DrawSunlight**: Domain-specific renderers. Each receives context, center coordinates, data objects, and color scheme. No DOM manipulation.

Pattern: `this.display(context, cx, cy, dataObject, colorPrimary, colorSecondary, colorTertiary)`

### Main Orchestrator (`overview.js`)
- Instantiates all data and draw modules
- Manages canvas sizing and update loop (60 FPS target via `settings.targetFps`)
- `drawTellurion()` is the render pipeline—calls each draw module in sequence
- `changeValue(value)` propagates user input to `TimeGregorian`

### Input & State Management
- **Input** (`input.js`): Captures mouse/touch events, calculates drag deltas, applies momentum decay (0.925 factor). Dispatches `changeValue` events to canvas.
- **State** (`state.js`): Boolean mode toggle between `MODE_TELLURION` (visualization) and `MODE_SETTINGS`. Toggles via ESC key, dispatches window events for mode changes.

### Settings UI (`js/settings/`)
- **Settings** (`settings.js`): Dynamically builds settings panel (appended to DOM).
- **ElementX** classes: Custom HTML builders for inputs, labels, headings. Each has `setup(parent, label, id, defaultValue, constraints)` pattern.
- Key settings: latitude/longitude (for sun/tide calculations), visual toggles (moon, tides, earth rotation, etc.), target FPS, time of day offset.

## Data Flow

```
User Drag Input → Input class (calculates delta) → 
  CustomEvent 'changeValue' → Overview.changeValue() → 
  TimeGregorian.changeValue() → state updated →
  Update Loop (every 16ms at 60 FPS) → Overview.update() →
  [Query all data modules] → Overview.drawTellurion() →
  [All Draw modules render to canvas]
```

## Key Conventions & Patterns

### Size & Coordinate System
- All sizes are relative to reference canvas dimension (1024px)
- Size object `{width: scalar, height: scalar}` passed to DrawShared; all drawing multiplies by this
- Polar coordinate system: angles measured from 0° (top), increasing clockwise
- Center point typically canvas center (cx, cy)

### Color Scheme
Settings defines app-wide palette:
```javascript
colorHighlight = '#FFFFFF'      // Emphasis
colorPrimary = '#D9D9D9'        // Main elements
colorSecondary = '#7e8588'      // Secondary elements
colorTertiary = '#3E4446'       // Tertiary/faint elements
colorBackground = '#3B4143'     // Canvas background
colorDark = '#2B3437'           // Dark accents
colorAscent = '#EE4B2B'         // Highlight (red/orange)
```

### JavaScript Class Pattern
Vanilla JavaScript with constructor functions (no ES6 classes):
```javascript
function ClassName() {
  this.property = value;
  this.method = function() { ... };
}
```

### Event Communication
- Custom events dispatched on `window` or canvas for mode changes and input
- `state.setup(input)` registers listener for `settingsToggled` event
- No global state except `globals`, `settings`, `state` variables in HTML

### Constants Definition
Hardcoded in module constructors (not externalized to config file). Example from `overview.js`:
- Real-world moon/earth diameter ratios
- Visual sizing scalars (SUN_SIZE, EARTH_SIZE, MOON_SIZE)
- Line widths and graduation tick lengths

## Adding New Features

### Adding a New Celestial Object (e.g., Venus)
1. Create `js/data/venus/venuswrapper.js` with calculation logic
2. Create `js/draw/drawvenus.js` following DrawSun pattern
3. Add to Overview constructor: `this.venusData = null`, instantiate DrawVenus
4. Call in `drawTellurion()` after sun but before moon
5. Add toggles in Settings

### Adding a New Visual Mode
1. Add mode constant to `State` (e.g., `MODE_DETAILS = "modeDetails"`)
2. Create new event and mode toggle logic in State
3. Conditionally render in Overview or draw modules based on `state.mode`
4. Update Input to handle key bindings for new mode

### Modifying Data Calculations
Data modules are isolated. Modify target module (e.g., `TimeGregorian`) without affecting others. Wrapper methods must maintain stable output object structure (properties like `this.result.*`).

## Testing & Debugging Notes

- **No build step**: Load `index.html` directly in browser (using local server for API calls)
- **Real-time updates**: Settings changes trigger recalculation immediately; watch browser console for API fetch errors
- **Time travel**: Drag left (past) or right (future)—time changes are applied to all data modules uniformly
- **Visual troubleshooting**: Check color overrides in Settings if elements seem invisible; verify canvas size with `overview.size` in console

## Known Quirks & Gotchas

- **Sunlight highlights bug** (noted in DO.md): Broken when `midnightTop === false` or offset applied. Related to DrawSunlight math.
- **Tide API key**: Requires Stormglass API key set in globals; missing key causes silent fetch failure
- **Momentum decay**: Input applies 0.925 factor; adjust for "drag feeling"
- **Canvas scaling**: Canvas size set in Overview.update() via window dimensions; elements scale proportionally via `size` object
