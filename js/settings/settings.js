// Browser geolocation is the device's current position. Prefer that device's
// IANA zone when the settings list includes it; otherwise follow device time.
function applyDeviceTimeZone(zone)
{
  const name = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const options = zone.options ? Array.from(zone.options, option => option.value) : null;
  zone.value = name && (!options || options.includes(name)) ? name : "";
  localStorage.setItem("settingZone", zone.value);
  return zone.value;
}

const qualityOptions = {
  Automatic: "Adjusts animation to keep the clock responsive.",
  High: "Simulates weather in full detail.",
  Medium: "Uses simpler weather animations.",
  Low: "Updates the sky without continuous animation."
};

function readQuality(storage) {
  const choice = storage.getItem("sky-quality");
  if (Object.hasOwn(qualityOptions, choice)) return choice;
  const automatic = storage.getItem("sky-automaticQuality");
  if (automatic === "true") return "Automatic";
  if (storage.getItem("sky-lowPerformance") === "true" ||
      storage.getItem("sky-constantAnimation") === "false") return "Low";
  return automatic === "false" ? "High" : "Automatic";
}

function Settings()
{
  this.container;

  // These layers are always enabled, even with old hidden preferences.
  for (const layer of ["timeOfDay", "wind", "waves", "uv", "weather", "tide"])
    this[layer] = {value: true};
  this.year;

  this.settings = [];

  this.colorHighlight = '#FFFFFF';
  this.colorPrimary = '#D9D9D9'; // #EEE
  this.colorSecondary = '#7e8588' //'#5D6163'; // #999 #666
  this.colorTertiary = '#3E4446'; // #333
  this.colorBackground = '#3A3F41'; // #1E1E1E
  this.colorDark = '#1B2022';
  this.colorAscent = '#EE4B2B';

  // Geocoders and the globe can return valid aliases and fixed-offset zones
  // that Intl.supportedValuesOf omits. Restore those options on reload too.
  this.selectZone = function(name)
  {
    if (name && !Array.from(this.zone.options).some(option => option.value === name)) {
      try {
        new Intl.DateTimeFormat("en", {timeZone: name});
      } catch {
        name = "";
      }
      if (name) this.zone.add(new Option(name.replaceAll("_", " "), name));
    }
    this.zone.value = name || "";
  }

  this.setup = function(container)
  {
    this.container = container;
    this.dialog = document.getElementById("settingsDialog");
    const title = document.getElementById("settingsTitle");
    const back = document.getElementById("settingsBack");
    const parent = document.createElement("div");
    parent.className = "settings-page";
    container.append(parent);
    const subpage = (id, label, onClose) => {
      const page = document.createElement("section");
      page.className = "settings-page";
      page.id = id;
      page.setAttribute("aria-label", label);
      page.hidden = true;
      container.append(page);
      const link = new ElementButton();
      const show = open => {
        if (!open) onClose?.();
        back.hidden = !open;
        back.onclick = open ? () => show(false) : null;
        parent.hidden = open;
        page.hidden = !open;
        container.scrollTop = 0;
        title.textContent = open ? label : "Settings";
        if (this.dialog.open)
          (open ? back : link.button).focus({preventScroll: open});
      };
      link.setup(parent, label, () => show(true));
      link.button.setAttribute("aria-controls", id);
      return {page, show, link: link.button};
    };

    const option = (name, label, initial = true, page = parent) => {
      const box = this[name] = new ElementCheckbox();
      box.setup(page, label, "sky-" + name, initial);
      this.settings.push(box);
    };
    new ElementH2().setup(parent, "Display");
    const quality = subpage("qualitySettings", "Quality");
    this.showQualityPage = quality.show;
    const current = document.createElement("span");
    quality.link.append(current);
    this.setQuality = choice => {
      this.quality = choice;
      current.textContent = choice;
      for (const button of quality.page.children)
        button.setAttribute("aria-pressed", String(button.value === choice));
    };
    for (const [choice, description] of Object.entries(qualityOptions)) {
      const row = new ElementButton();
      row.setup(quality.page, choice, () => this.setQuality(choice));
      row.button.value = choice;
      const detail = document.createElement("small");
      detail.textContent = description;
      row.button.append(detail);
    }
    this.setQuality(readQuality(localStorage));

    new ElementH2().setup(parent, "Data and tools");
    const weather = subpage("weatherLocation", "Weather and location", () => this.citySearch.clear());
    const weatherPage = weather.page;
    this.showWeatherPage = weather.show;
    new ElementLabel().setup(weatherPage, "Drag the globe in Map view or search for a city here. Forecasts load when the globe stops moving.");

    // GEOLOCATION
    let titleGeolocation = new ElementH2();
    titleGeolocation.setup(weatherPage, "Geolocation");

    this.locationSummary = document.getElementById("locationSummary");
    this.citySearch = new CitySearch(document.getElementById("citySearch"), place => this.onCitySelected(place));
    weatherPage.append(this.citySearch.container);
    const coordinate = (key, defaultValue, limit) => {
      const stored = Number(localStorage.getItem(key) ?? defaultValue);
      const field = {
        defaultValue,
        value: Number.isFinite(stored) && Math.abs(stored) <= limit ? stored : defaultValue,
        setValue(value) { this.value = value; },
        save() { localStorage.setItem(key, this.value); }
      };
      this.settings.push(field);
      return field;
    };
    this.latitude = coordinate("settingLatitude", globals.DEFAULT_LATITUDE, 90);
    this.longitude = coordinate("settingLongitude", globals.DEFAULT_LONGITUDE, 180);

    this.geolocation = new ElementCheckbox();
    this.geolocation.setup(weatherPage, "Use browser location", "settingGeolocation", false, "getBrowserGeolocation");
    this.geolocation.button.addEventListener("getBrowserGeolocation", this, true);
    this.settings.push(this.geolocation);

    const zone = document.createElement("label");
    zone.className = "overview-button";
    zone.textContent = "Time zone";
    this.zone = document.createElement("select");
    this.zone.add(new Option("Device time", ""));
    for (const name of ["UTC", ...(Intl.supportedValuesOf?.("timeZone") || ["Pacific/Auckland"])]) {
      this.zone.add(new Option(name.replaceAll("_", " "), name));
    }
    const defaultCity = Number(this.latitude.value) === AUCKLAND.lat && Number(this.longitude.value) === AUCKLAND.lon;
    const savedZone = localStorage.getItem("settingZone");
    // The map added fixed ocean offsets to the menu. Recheck those positions
    // against the current bands, leaving named zones and device time alone.
    const ocean = savedZone?.startsWith("Etc/GMT") && !localStorage.getItem("settingCity") && !this.geolocation.value;
    this.selectZone(ocean ? releaseTimezone(this.latitude.value, this.longitude.value)
      : savedZone ?? (defaultCity ? AUCKLAND.zone : ""));
    zone.append(this.zone);
    weatherPage.append(zone);

    new ElementH2().setup(weatherPage, "Forecasts");
    option("forecast", "Online forecasts", true, weatherPage);
    option("shareLocation", "Forecasts for custom coordinates", true, weatherPage);
    new ElementLabel().setup(weatherPage, "Open-Meteo receives the selected coordinates rounded to 0.01°. Forecasts are cached for up to three hours. Map shows a dash for unavailable data. Clock labels simulated conditions.");
    this.weatherStatus = document.createElement("div");
    this.weatherStatus.className = "overview-setting-label";
    weatherPage.append(this.weatherStatus);

    new ElementH2().setup(weatherPage, "Local tides");
    new ElementLabel().setup(weatherPage, "Sea estimates height above chart datum (CD). Central Auckland uses 1.94 m. For another port, enter the local mean sea level (MSL) above chart datum in metres. Otherwise Sea shows metres relative to MSL. Do not use these estimates for navigation.");
    this.chartDatum = new ElementText();
    this.chartDatum.setup(weatherPage, "MSL above chart datum (m)", "settingChartDatum", "");
    this.chartDatum.input.type = "number";
    this.chartDatum.input.step = "any";
    this.chartDatum.input.placeholder = "Auto";
    this.settings.push(this.chartDatum);
    new ElementLabel().setup(weatherPage, "Add a Stormglass key for local high and low tide times and heights.");
    this.stormglassKey = new ElementText();
    this.stormglassKey.setup(weatherPage, "Stormglass API key", "settingStormglassKey", globals.DEFAULT_API_KEY);
    this.stormglassKey.input.type = "password";
    this.stormglassKey.input.placeholder = "Optional";
    if (this.stormglassKey.value === globals.DEFAULT_API_KEY) this.stormglassKey.setValue("");
    this.stormglassKey.defaultValue = "";
    this.settings.push(this.stormglassKey);
    this.tideStatus = document.createElement("span");
    this.tideStatus.className = "overview-setting-label";
    weatherPage.append(this.tideStatus);

    // Auto-request browser geolocation if previously enabled
    if (this.geolocation.value)
    {
      this.requestBrowserGeolocation();
    }

    this.year = new ElementCheckbox();
    this.year.setup(parent, "Show Year", "settingShowYear", false);
    this.year.button.hidden = true;
    this.settings.push(this.year);

    // COLORS
    var cssRoot = document.querySelector(':root');
    cssRoot.style.setProperty('--color-highlight', this.colorHighlight);
    cssRoot.style.setProperty('--color-primary', this.colorPrimary);
    cssRoot.style.setProperty('--color-secondary', this.colorSecondary);
    cssRoot.style.setProperty('--color-tertiary', this.colorTertiary);
    cssRoot.style.setProperty('--color-background', this.colorBackground);
    cssRoot.style.setProperty('--color-dark', this.colorDark);
    cssRoot.style.setProperty('--color-ascent', this.colorAscent);

    const view = subpage("viewSettings", "View");
    this.showViewPage = view.show;
    for (const choice of document.querySelectorAll("#viewModeSwitch button[data-mode]")) {
      const button = choice.cloneNode(true);
      button.className = "overview-button";
      view.page.append(button);
    }

    const timeline = new ElementButton();
    timeline.setup(parent, "Timeline");
    timeline.button.id = "settingsTimeline";
    timeline.button.setAttribute("aria-controls", "timeline");
    timeline.button.setAttribute("aria-haspopup", "dialog");

    new ElementH2().setup(parent, "System");
    const credits = subpage("dataSources", "Data sources and licences");
    const sources = credits.page;
    this.showCredits = credits.show;
    const source = (...args) => new ElementLabel().setupWithLink(sources, ...args);
    source("City search from ", "Open-Meteo", "https://open-meteo.com/en/docs/geocoding-api", " using GeoNames data.");
    source("Time zone boundaries adapted from ", "Timezone Boundary Builder", "https://github.com/evansiroky/timezone-boundary-builder", ".");
    source("© ", "OpenStreetMap contributors", "https://www.openstreetmap.org/copyright", " (ODbL 1.0).");
    source("Ocean time zones from ", "Natural Earth", "https://www.naturalearthdata.com/", " (public domain).");
    source("Hourly weather and wind in knots from ", "Open-Meteo", "https://open-meteo.com/", ".");
    source("Wave forecasts from ", "Open-Meteo Marine", "https://open-meteo.com/en/docs/marine-weather-api",
      " (ECMWF, DWD, NOAA and Copernicus Marine). The Clock ring shows tide or wave height. The blue outline in Map is decorative.");
    source("Auckland chart datum from ", "LINZ standard port tidal levels",
      "https://www.linz.govt.nz/guidance/marine-information/tide-prediction-guidance/standard-port-tidal-levels", ".");
    source("Aurora forecasts from ", "NOAA SWPC", "https://www.swpc.noaa.gov/products/aurora-30-minute-forecast",
      ". The clock checks your location on this device.");
    source("The tide ring uses modelled sea level. Add a ", "Stormglass", "https://stormglass.io/",
      " key for local tide heights and times.");
    source("Sun and Moon positions from ", "SunCalc", "https://github.com/mourner/suncalc", " by Vladimir Agafonkin.");
    source("Sky and eclipse calculations use ", "Astronomy Engine", "https://github.com/cosinekitty/astronomy",
      " by Don Cross (MIT licence).");
    source("Star data adapted from ", "HYG v4.1", "https://github.com/astronexus/HYG-Database/tree/main/hyg/CURRENT",
      " by David Nash, Astronexus. The clock uses 8,920 stars with rounded coordinates, magnitudes and colour indices.");
    source("The original and adapted star data use ", "CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/", ".");

    const labs = new ElementButton();
    labs.setup(parent, "Labs");
    labs.button.id = "debugToggle";
    labs.button.setAttribute("aria-controls", "debugPanel");
    labs.button.setAttribute("aria-expanded", "false");

    let resetButton = new ElementButton();
    resetButton.setup(parent, "Reset", () => this.resetDefaults());

    // SETUP
    this.refreshLocationRow();
    this.hideSettings();
  }

  // Manual locations supersede browser tracking. Only a change of port
  // invalidates a chart datum entered for the previous location.
  this.setLocation = function(lat, lon, zone, city = "")
  {
    if (lat !== Number(this.latitude.value) || lon !== Number(this.longitude.value)) {
      this.chartDatum.setValue("");
      this.chartDatum.save();
    }
    if (this.geolocation.value) {
      this.geolocation.setValue(false);
      this.geolocation.save();
    }
    this.latitude.setValue(lat);
    this.longitude.setValue(lon);
    this.latitude.save();
    this.longitude.save();
    this.selectZone(zone);
    localStorage.setItem("settingZone", this.zone.value);
    localStorage.setItem("settingCity", city);
    this.refreshLocationRow();
  }

  this.refreshLocationRow = function()
  {
    if (!this.locationSummary) return;
    const lat = Number(this.latitude.value);
    const lon = Number(this.longitude.value);
    const city = localStorage.getItem("settingCity") ||
      (lat === AUCKLAND.lat && lon === AUCKLAND.lon ? "Auckland" : "");
    const coords = Math.abs(lat).toFixed(2) + "\u00b0 " + (lat < 0 ? "S" : "N") + ", " +
      Math.abs(lon).toFixed(2) + "\u00b0 " + (lon < 0 ? "W" : "E");
    this.locationSummary.textContent = city ? city + " \u00b7 " + coords : coords;
  }

  this.setupState = function()
  {
    window.addEventListener(globals.MODE_TELLURION, this, true);
    window.addEventListener(globals.MODE_SETTINGS, this, true);
  }

  Settings.prototype.handleEvent = function(event) 
  {
    if (event.type === globals.MODE_TELLURION)
    {
      this.saveSettings();
      this.hideSettings();
    }
    else if (event.type === globals.MODE_SETTINGS)
    {
      this.showSettings();
    }
    else if (event.type == "getBrowserGeolocation")
    {
      console.log("Geolocation setting changed: " + this.geolocation.value);
      this.geolocation.save();
      if (this.geolocation.value)
      {
        // Geolocation checkbox was toggled ON - request browser geolocation
        this.requestBrowserGeolocation();
      }
    }
    else
    {
      console.warn("Unhandled settings event: " + event.type);
    }
  }

  let locationRequest = 0;
  this.requestBrowserGeolocation = function()
  {
    const request = ++locationRequest;
    const active = () => request === locationRequest && this.geolocation.value;
    const failed = () => {
      if (!active()) return;
      this.geolocation.setValue(false);
      this.geolocation.save();
    };
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (!active()) return;
      this.chartDatum.setValue("");
      this.chartDatum.save();
      this.latitude.setValue(coords.latitude);
      this.longitude.setValue(coords.longitude);
      this.latitude.save();
      this.longitude.save();
      applyDeviceTimeZone(this.zone);
      localStorage.setItem("settingCity", "");
      this.refreshLocationRow();
      // A permission prompt may finish after Settings closes.
      this.container?.dispatchEvent(new Event("input", {bubbles: true}));
    }, failed);
  }

  this.hideSettings = function()
  {
    this.dialog.close();
    this.showWeatherPage(false);
    this.showCredits(false);
    this.showViewPage(false);
    this.showQualityPage(false);
  }
  this.showSettings = function()
  {
    if (!this.dialog.open) this.dialog.showModal();
  }

  this.saveSettings = function()
  {
    for (let i = 0; i < this.settings.length; i++)
    {
      this.settings[i].save();      
    }
    localStorage.setItem("sky-quality", this.quality);
    localStorage.setItem("settingZone", this.zone.value);
  }

  this.resetDefaults = function()
  {
    for (let i = 0; i < this.settings.length; i++)
    {
      let s = this.settings[i];
      if (s.defaultValue !== undefined)
      {
        if (typeof s.setValue === "function")
        {
          s.setValue(s.defaultValue);
        }
        else if (s.input)
        {
          s.input.value = s.defaultValue;
        }
      }
    }
    this.setQuality("Automatic");
    writeViewMode("clock");
    overview.globeStyle = resetGlobeStyle(localStorage);
    overview.globeZoom = 1;
    window.dispatchEvent(new Event("viewModeChanged"));
    localStorage.setItem("settingCity", "");
    this.zone.value = AUCKLAND.zone;
    this.saveSettings();
    this.refreshLocationRow();
  }
}
