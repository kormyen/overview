function Settings()
{
  this.container;

  this.timeOfDay;
  this.earthRotate;
  this.year;
  this.sunBands;
  this.moon;
  this.midnightTop;
  this.earthOutline;
  this.graduationHighlight;
  this.graduationSunlight;

  this.settings = [];

  this.colorHighlight = '#FFFFFF';
  this.colorPrimary = '#D9D9D9'; // #EEE
  this.colorSecondary = '#7e8588' //'#5D6163'; // #999 #666
  this.colorTertiary = '#3E4446'; // #333
  this.colorBackground = '#3A3F41'; // #1E1E1E
  this.colorDark = '#1B2022';
  this.colorAscent = '#EE4B2B';

  this.setup = function(parent)
  {
    this.container = parent;

    let titleSettings = new ElementH1();
    titleSettings.setup(this.container, "Settings");

    const option = (name, label, initial = true) => {
      const box = this[name] = new ElementCheckbox();
      box.setup(parent, label, "sky-" + name, initial);
      this.settings.push(box);
    };
    option("constantAnimation", "Constant animation");
    option("sky", "Weather dial");
    const examples = document.createElement("label");
    examples.className = "overview-button";
    examples.textContent = "Preview";
    this.sample = document.createElement("select");
    this.sample.add(new Option("Live clock", ""));
    SKY_EXAMPLES.forEach((name, i) => this.sample.add(new Option(name, String(i))));
    examples.append(this.sample);
    parent.append(examples);
    this.sample.disabled = !this.sky.value;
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
    option("nearby", "Nearby hour marks only");
    option("temperatureRange", "Show high and low temperatures");
    option("wind", "Wind ribbons");
    option("waves", "Wave height contour");
    option("tideMarks", "Tide metre marks", false);
    option("uv", "UV index and glow");
    option("weather", "Cloud, rain, fog and snow");
    option("events", "Sky events");
    option("constellations", "Constellation guides", false);
    option("forecast", "Online forecasts");
    option("shareLocation", "Forecasts for custom coordinates", false);
    new ElementLabel().setupWithLink(parent, "Weather data by ", "Open-Meteo", "https://open-meteo.com/", ". Sends the default Auckland position or enabled custom coordinates rounded to 0.01°.");
    new ElementLabel().setupWithLink(parent, "Wave forecasts by ", "Open-Meteo Marine", "https://open-meteo.com/en/docs/marine-weather-api", " (ECMWF, DWD, NOAA and Copernicus Marine). The line rises with the tide. Changes in wave height make small adjustments to the curve.");
    new ElementLabel().setupWithLink(parent, "Aurora forecast by ", "NOAA SWPC", "https://www.swpc.noaa.gov/products/aurora-30-minute-forecast", ". Location checked on this device.");
    this.weatherStatus = document.createElement("div");
    this.weatherStatus.className = "overview-setting-label";
    parent.append(this.weatherStatus);

    // GEOLOCATION
    let titleGeolocation = new ElementH2();
    titleGeolocation.setup(this.container, "Geolocation");
    let labelGeolocation1 = new ElementLabel();
    labelGeolocation1.setup(this.container, "Used for sunlight and tide calculations.");

    this.latitude = new ElementText();
    this.latitude.setup(this.container, "Latitude", "settingLatitude", globals.DEFAULT_LATITUDE, {
      min: -90,
      max: 90
    });
    this.settings.push(this.latitude);
    this.longitude = new ElementText();
    this.longitude.setup(this.container, "Longitude", "settingLongitude", globals.DEFAULT_LONGITUDE, {
      min: -180,
      max: 180
    });
    this.settings.push(this.longitude);

    this.geolocation = new ElementCheckbox();
    this.geolocation.setup(this.container, "Get Browser Geolocation", "settingGeolocation", false, "getBrowserGeolocation");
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
    this.zone.value = localStorage.getItem("settingZone") || "";
    zone.append(this.zone);
    parent.append(zone);

    // Auto-request browser geolocation if previously enabled
    if (this.geolocation.value)
    {
      this.requestBrowserGeolocation();
    }

    // TIME OF DAY
    let titleTimeOfDay = new ElementH2();
    titleTimeOfDay.setup(this.container, "Day");

    this.timeOfDay = new ElementCheckbox();
    this.timeOfDay.setup(this.container, "Show day", "settingTimeOfDay", true);
    this.settings.push(this.timeOfDay);

    this.timeHand = new ElementCheckbox();
    this.timeHand.setup(this.container, "Time Hand", "settingTimeHand", false);
    this.settings.push(this.timeHand);

    this.earthRotate = new ElementCheckbox();
    this.earthRotate.setup(this.container, "Rotation", "settingEarthRotate", false);
    this.settings.push(this.earthRotate);

    this.midnightTop = new ElementCheckbox();
    this.midnightTop.setup(this.container, "Midnight Top", "settingMidnightTop", false);
    this.settings.push(this.midnightTop);

    this.sunBands = new ElementCheckbox();
    this.sunBands.setup(this.container, "Sun Bands", "settingSunBands", false);
    this.settings.push(this.sunBands);

    this.earthOutline = new ElementCheckbox();
    this.earthOutline.setup(this.container, "Planet Outline", "settingPlanetOutline", false);
    this.settings.push(this.earthOutline);

    this.graduationMinimal = new ElementCheckbox();
    this.graduationMinimal.setup(this.container, "Graduation Minimal", "settingGraduationMinimal", true);
    this.settings.push(this.graduationMinimal);

    this.graduationHighlight = new ElementCheckbox();
    this.graduationHighlight.setup(this.container, "Graduation Highlight", "settingGraduationHighlight", true);
    this.settings.push(this.graduationHighlight);

    this.graduationSunlight = new ElementCheckbox();
    this.graduationSunlight.setup(this.container, "Graduation Sunlight", "settingGraduationSunlight", true);
    this.settings.push(this.graduationSunlight);

    this.graduationRiseSetDisplay = new ElementCheckbox();
    this.graduationRiseSetDisplay.setup(this.container, "Graduation Rise Set Display", "settingGraduationRiseSetDisplay", true);
    this.settings.push(this.graduationRiseSetDisplay);

    // YEAR
    let titleYear = new ElementH2();
    titleYear.setup(this.container, "Year");

    this.year = new ElementCheckbox();
    this.year.setup(this.container, "Show Year", "settingShowYear", false);
    this.settings.push(this.year);

    // MOON
    let titleMoon = new ElementH2();
    titleMoon.setup(this.container, "Moon");

    this.moon = new ElementCheckbox();
    this.moon.setup(this.container, "Show Moon", "settingShowMoon", true);
    this.settings.push(this.moon);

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
    titleTide.setup(this.container, "Tide");

    let labelTide = new ElementLabel();
    labelTide.setupWithLink(this.container, "The tide curve uses modelled sea level. Add a ", "Stormglass", "https://stormglass.io/", " key for local tide heights and times.")

    this.stormglassKey = new ElementText();
    this.stormglassKey.setup(this.container, "Stormglass API key", "settingStormglassKey", globals.DEFAULT_API_KEY);
    this.stormglassKey.input.type = "password";
    this.stormglassKey.input.placeholder = globals.DEFAULT_API_KEY;
    if (this.stormglassKey.value === globals.DEFAULT_API_KEY) this.stormglassKey.setValue("");
    this.stormglassKey.defaultValue = "";
    this.settings.push(this.stormglassKey);
    this.tideStatus = document.createElement("span");
    this.tideStatus.className = "overview-setting-label";
    parent.append(this.tideStatus);

    this.tide = new ElementCheckbox();
    this.tide.setup(this.container, "Show Tide", "settingShowTide", true);
    this.settings.push(this.tide);

    // RESET BUTTON
    let titleDanger = new ElementH2();
    titleDanger.setup(this.container, "Reset");
    let labelDanger1 = new ElementLabel();
    labelDanger1.setup(this.container, "Immediately reset all settings to default values.");

    let resetButton = new ElementButton();
    resetButton.setup(this.container, "RESET", ()=>{ this.resetDefaults(); });

    // SETUP
    this.hideSettings();
  }

  this.update = function()
  {
    this.sample.disabled = !this.sky.value;
    if (!this.sky.value) this.sample.value = "";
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
    this.container.style.display = "none";
  }
  this.showSettings = function()
  {
    this.container.style.display = "flex";
    
    for (const field of [this.timeHand, this.earthRotate, this.midnightTop, this.sunBands,
      this.earthOutline, this.graduationMinimal, this.graduationHighlight,
      this.graduationSunlight, this.graduationRiseSetDisplay]) {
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
    this.zone.value = "";
    this.glow.value = "150";
    this.glow.oninput();
    this.sample.value = "";
    this.saveSettings();
  }
}