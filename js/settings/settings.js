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

function Settings()
{
  this.container;

  this.timeOfDay;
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
    const parent = document.createElement("div");
    parent.className = "settings-page";
    container.append(parent);
    const subpage = (id, label) => {
      const page = document.createElement("section");
      page.className = "settings-page";
      page.id = id;
      page.setAttribute("aria-label", label);
      page.hidden = true;
      container.append(page);
      const link = new ElementButton();
      const back = new ElementButton();
      const show = open => {
        parent.hidden = open;
        page.hidden = !open;
        container.scrollTop = 0;
        title.textContent = open ? label : "Settings";
        if (this.dialog.open)
          (open ? back : link).button.focus({preventScroll: true});
      };
      link.setup(parent, label, () => show(true));
      link.button.setAttribute("aria-controls", id);
      back.setup(page, "Settings", () => show(false));
      back.button.classList.add("settings-back");
      back.button.setAttribute("aria-label", "Back to Settings");
      return {page, show};
    };

    const option = (name, label, initial = true, page = parent) => {
      const box = this[name] = new ElementCheckbox();
      box.setup(page, label, "sky-" + name, initial);
      this.settings.push(box);
    };
    option("lowPerformance", "Low performance mode", false);
    option("constantAnimation", "Constant animation");
    const weather = subpage("weatherLocation", "Weather and location");
    const weatherPage = weather.page;
    this.showWeatherPage = weather.show;
    new ElementLabel().setup(weatherPage, "The clock starts in central Auckland with live weather. For another location, choose it on the map or set the time zone and enable forecasts for custom coordinates. No key required.");

    const labs = new ElementButton();
    labs.setup(parent, "Labs");
    labs.button.id = "debugToggle";
    labs.button.setAttribute("aria-controls", "debugPanel");
    labs.button.setAttribute("aria-expanded", "false");
    option("monochrome", "Monochrome", false);
    option("wind", "Wind");
    option("waves", "Sea");
    option("uv", "UV");
    option("weather", "Special effects");
    // GEOLOCATION
    let titleGeolocation = new ElementH2();
    titleGeolocation.setup(weatherPage, "Geolocation");

    this.locationRow = new ElementButton();
    this.locationRow.setup(weatherPage, "Location", () => this.locationPicker.open());
    this.locationRow.button.id = "locationToggle";
    this.locationRow.button.setAttribute("aria-haspopup", "dialog");
    this.locationRow.button.setAttribute("aria-controls", "locationDialog");
    this.locationSummary = document.createElement("span");
    this.locationSummary.className = "location-summary";
    this.locationRow.button.append(this.locationSummary);

    this.latitude = new ElementText();
    this.latitude.setup(weatherPage, "Latitude", "settingLatitude", globals.DEFAULT_LATITUDE, {
      min: -90,
      max: 90
    });
    this.settings.push(this.latitude);
    this.longitude = new ElementText();
    this.longitude.setup(weatherPage, "Longitude", "settingLongitude", globals.DEFAULT_LONGITUDE, {
      min: -180,
      max: 180
    });
    this.settings.push(this.longitude);
    this.latitude.hide();
    this.longitude.hide();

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
    this.selectZone(localStorage.getItem("settingZone") ?? (defaultCity ? AUCKLAND.zone : ""));
    zone.append(this.zone);
    weatherPage.append(zone);
    this.zone.addEventListener("change", () => this.refreshLocationRow());

    new ElementH2().setup(weatherPage, "Forecasts");
    option("forecast", "Online forecasts", true, weatherPage);
    option("shareLocation", "Forecasts for custom coordinates", false, weatherPage);
    new ElementLabel().setup(weatherPage, "Forecasts use coordinates rounded to 0.01°. This device saves the last forecast. After three hours without an update, the clock shows simulated conditions. Dates outside the forecast also use simulated weather.");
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
    // An offset is only valid for the port where it was entered.
    for (const field of [this.latitude, this.longitude]) {
      field.input.addEventListener("input", () => this.chartDatum.setValue(""));
    }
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

    // TIME OF DAY
    let titleTimeOfDay = new ElementH2();
    titleTimeOfDay.setup(parent, "Day");

    this.timeOfDay = new ElementCheckbox();
    this.timeOfDay.setup(parent, "Show day", "settingTimeOfDay", true);
    this.settings.push(this.timeOfDay);

    option("minimalMarks", "Minimal graduations");
    // Preserve an existing preference for more detail until the new switch is saved.
    if (localStorage.getItem("sky-minimalMarks") === null &&
        ["sky-nearby", "settingGraduationMinimal"].some(key => localStorage.getItem(key) === "false"))
      this.minimalMarks.setValue(false);

    // YEAR
    let titleYear = new ElementH2();
    titleYear.setup(parent, "Year");

    this.year = new ElementCheckbox();
    this.year.setup(parent, "Show Year", "settingShowYear", false);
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

    // TIDE
    let titleTide = new ElementH2();
    titleTide.setup(parent, "Tide");

    this.tide = new ElementCheckbox();
    this.tide.setup(parent, "Show Tide", "settingShowTide", true);
    this.settings.push(this.tide);

    const credits = subpage("dataSources", "Data sources and licences");
    const sources = credits.page;
    this.showCredits = credits.show;
    const source = (...args) => new ElementLabel().setupWithLink(sources, ...args);
    source("Hourly weather and wind in knots from ", "Open-Meteo", "https://open-meteo.com/", ".");
    source("Wave forecasts from ", "Open-Meteo Marine", "https://open-meteo.com/en/docs/marine-weather-api",
      " (ECMWF, DWD, NOAA and Copernicus Marine). The ring brightens as the tide rises. Without tide data, brightness shows relative wave height.");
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

    // RESET BUTTON
    let titleDanger = new ElementH2();
    titleDanger.setup(parent, "Reset");
    let labelDanger1 = new ElementLabel();
    labelDanger1.setup(parent, "Immediately reset all settings to default values.");

    let resetButton = new ElementButton();
    resetButton.setup(parent, "RESET", ()=>{ this.resetDefaults(); });

    // SETUP
    this.locationPicker = new LocationPicker(this);
    this.refreshLocationRow();
    this.hideSettings();
  }

  this.applyZone = function(zone)
  {
    this.selectZone(zone);
    localStorage.setItem("settingZone", this.zone.value);
  }

  this.refreshLocationRow = function()
  {
    if (!this.locationSummary) return;
    const lat = Number(this.latitude.value);
    const lon = Number(this.longitude.value);
    this.locationSummary.textContent = formatMapLocation(lat, lon, this.zone.value);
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
      this.refreshLocationRow?.();
      // A permission prompt may finish after Settings closes.
      this.container?.dispatchEvent(new Event("input", {bubbles: true}));
    }, failed);
  }

  this.hideSettings = function()
  {
    this.locationPicker?.cancel();
    this.dialog.close();
    this.showWeatherPage(false);
    this.showCredits(false);
  }
  this.showSettings = function()
  {
    if (!this.dialog.open) this.dialog.showModal();
    
    if (this.lowPerformance.value) this.constantAnimation.hide();
    else this.constantAnimation.show();
    if (this.timeOfDay.value) this.minimalMarks.show();
    else this.minimalMarks.hide();
  }

  this.saveSettings = function()
  {
    for (let i = 0; i < this.settings.length; i++)
    {
      this.settings[i].save();      
    }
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
    this.zone.value = AUCKLAND.zone;
    this.saveSettings();
    this.refreshLocationRow();
  }
}