function Settings()
{
  this.container;

  this.timeOfDay;
  this.earthRotate;
  this.year;
  this.midnightTop;

  this.settings = [];

  this.colorHighlight = '#FFFFFF';
  this.colorPrimary = '#D9D9D9'; // #EEE
  this.colorSecondary = '#7e8588' //'#5D6163'; // #999 #666
  this.colorTertiary = '#3E4446'; // #333
  this.colorBackground = '#3A3F41'; // #1E1E1E
  this.colorDark = '#1B2022';
  this.colorAscent = '#EE4B2B';

  this.setup = function(container)
  {
    this.container = container;
    this.dialog = document.getElementById("settingsDialog");
    const title = document.getElementById("settingsTitle");
    const parent = document.createElement("div");
    const weatherPage = document.createElement("section");
    parent.className = weatherPage.className = "settings-page";
    weatherPage.id = "weatherLocation";
    weatherPage.setAttribute("aria-label", "Weather and location");
    weatherPage.hidden = true;
    container.append(parent, weatherPage);

    const option = (name, label, initial = true, page = parent) => {
      const box = this[name] = new ElementCheckbox();
      box.setup(page, label, "sky-" + name, initial);
      this.settings.push(box);
    };
    option("constantAnimation", "Constant animation");
    const weatherButton = new ElementButton();
    const back = new ElementButton();
    this.showWeatherPage = open => {
      parent.hidden = open;
      weatherPage.hidden = !open;
      container.scrollTop = 0;
      title.textContent = open ? "Weather and location" : "Settings";
      if (this.dialog.open)
        (open ? back : weatherButton).button.focus({preventScroll: true});
    };
    weatherButton.setup(parent, "Weather and location", () => this.showWeatherPage(true));
    weatherButton.button.setAttribute("aria-controls", weatherPage.id);
    back.setup(weatherPage, "Settings", () => this.showWeatherPage(false));
    back.button.classList.add("settings-back");
    back.button.setAttribute("aria-label", "Back to Settings");
    new ElementLabel().setup(weatherPage, "The clock starts in central Auckland with live weather. For another location, set your coordinates and time zone and enable forecasts for custom coordinates. No key required.");

    const labs = new ElementButton();
    labs.setup(parent, "Labs");
    labs.button.id = "debugToggle";
    labs.button.setAttribute("aria-controls", "debugPanel");
    labs.button.setAttribute("aria-expanded", "false");
    option("monochrome", "Monochrome", false);
    option("sky", "Weather dial");
    const brightness = document.createElement("label");
    brightness.className = "overview-button";
    const amount = document.createElement("span");
    this.glow = document.createElement("input");
    this.glow.type = "range";
    this.glow.max = "200";
    this.glow.step = "5";
    this.glow.value = localStorage.getItem("sky-glow") ?? "150";
    this.glow.oninput = () => amount.textContent = "Glow " + this.glow.value + "%";
    this.glow.oninput();
    brightness.append(amount, this.glow);
    parent.append(brightness);
    option("temperatureRange", "Show high and low temperatures");
    option("wind", "Wind ribbons");
    option("waves", "Water ring");
    option("tideMarks", "Tide metre marks", false);
    option("uv", "UV index and glow");
    option("weather", "Cloud, rain, fog and snow");
    option("events", "Sky events");
    // GEOLOCATION
    let titleGeolocation = new ElementH2();
    titleGeolocation.setup(weatherPage, "Geolocation");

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
    this.zone.value = localStorage.getItem("settingZone") ?? (defaultCity ? AUCKLAND.zone : "");
    zone.append(this.zone);
    weatherPage.append(zone);

    new ElementH2().setup(weatherPage, "Forecasts");
    option("forecast", "Online forecasts", true, weatherPage);
    option("shareLocation", "Forecasts for custom coordinates", false, weatherPage);
    new ElementLabel().setup(weatherPage, "Forecasts use coordinates rounded to 0.01°. This device saves the last forecast. After three hours without an update, the clock shows simulated conditions. Dates outside the forecast also use simulated weather.");
    this.weatherStatus = document.createElement("div");
    this.weatherStatus.className = "overview-setting-label";
    weatherPage.append(this.weatherStatus);

    new ElementH2().setup(weatherPage, "Local tides");
    new ElementLabel().setup(weatherPage, "Coastal sea levels use a model. Add a Stormglass key for local high and low tide times and heights.");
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

    this.timeHand = new ElementCheckbox();
    this.timeHand.setup(parent, "Time Hand", "settingTimeHand", false);
    this.settings.push(this.timeHand);

    this.earthRotate = new ElementCheckbox();
    this.earthRotate.setup(parent, "Rotation", "settingEarthRotate", false);
    this.settings.push(this.earthRotate);

    this.midnightTop = new ElementCheckbox();
    this.midnightTop.setup(parent, "Midnight Top", "settingMidnightTop", false);
    this.settings.push(this.midnightTop);

    option("minimalMarks", "Minimal hour marks");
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

    const sources = document.createElement("div");
    sources.id = "dataSources";
    sources.hidden = true;
    const credits = new ElementButton();
    credits.setup(parent, "Data sources and licences", () => {
      sources.hidden = !sources.hidden;
      credits.button.setAttribute("aria-expanded", String(!sources.hidden));
    });
    credits.button.setAttribute("aria-controls", sources.id);
    credits.button.setAttribute("aria-expanded", "false");
    parent.append(sources);
    const source = (...args) => new ElementLabel().setupWithLink(sources, ...args);
    source("Hourly weather and wind in knots from ", "Open-Meteo", "https://open-meteo.com/", ".");
    source("Wave forecasts from ", "Open-Meteo Marine", "https://open-meteo.com/en/docs/marine-weather-api",
      " (ECMWF, DWD, NOAA and Copernicus Marine). The ring brightens as the tide rises. Without tide data, brightness shows relative wave height.");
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
    this.hideSettings();
  }

  this.update = function()
  {
    if (this.sky.value || this.stormglassKey.input.value.trim()) this.tide.show();
    else this.tide.hide();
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

  this.requestBrowserGeolocation = function()
  {
    const failed = () => {
      this.geolocation.setValue(false);
      this.geolocation.save();
    };
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (!this.geolocation.value) return;
      this.latitude.setValue(coords.latitude);
      this.longitude.setValue(coords.longitude);
      this.latitude.save();
      this.longitude.save();
    }, failed);
  }

  this.hideSettings = function()
  {
    this.dialog.close();
    this.showWeatherPage(false);
  }
  this.showSettings = function()
  {
    if (!this.dialog.open) this.dialog.showModal();
    
    for (const field of [this.timeHand, this.earthRotate, this.midnightTop, this.minimalMarks]) {
      if (this.timeOfDay.value && !(this.sky.value && field === this.timeHand)) field.show();
      else field.hide();
    }
  }

  this.saveSettings = function()
  {
    for (let i = 0; i < this.settings.length; i++)
    {
      this.settings[i].save();      
    }
    localStorage.setItem("sky-glow", this.glow.value);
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
    this.glow.value = "150";
    this.glow.oninput();
    this.saveSettings();
  }
}