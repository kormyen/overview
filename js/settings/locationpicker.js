"use strict";

class LocationPicker {
  constructor(settings) {
    this.settings = settings;
    this.dialog = document.getElementById("locationDialog");
    this.search = document.getElementById("locationSearch");
    this.results = document.getElementById("locationResults");
    this.status = document.getElementById("locationStatus");
    this.map = document.getElementById("locationMap");
    this.svg = document.getElementById("locationSvg");
    this.pin = document.getElementById("locationPin");
    this.tooltip = document.getElementById("locationTooltip");
    this.guide = document.getElementById("locationLatGuide");
    this.saved = null;
    this.draft = null;
    this.searchTimer = 0;
    this.searchAbort = null;
    this.dragging = false;

    this.svg.innerHTML = WORLD_COAST_PATHS.map(d => `<path d="${d}"/>`).join("");
    document.getElementById("locationGeolocate").onclick = () => this.locate();
    document.getElementById("closeLocation").onclick = () => this.cancel();
    document.getElementById("cancelLocation").onclick = () => this.cancel();
    document.getElementById("confirmLocation").onclick = () => this.confirm();
    this.dialog.addEventListener("cancel", event => {
      event.preventDefault();
      this.cancel();
    });
    this.dialog.addEventListener("click", event => {
      if (event.target === this.dialog) this.cancel();
    });
    this.search.addEventListener("input", () => this.queueSearch());
    this.search.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (!this.results.hidden) this.hideResults();
        else this.cancel();
      }
    });
    this.map.addEventListener("pointerdown", event => this.pointerDown(event));
    this.map.addEventListener("pointermove", event => this.pointerMove(event));
    this.map.addEventListener("pointerup", event => this.pointerUp(event));
    this.map.addEventListener("pointercancel", event => this.pointerUp(event));
  }

  currentSaved() {
    return {
      lat: Number(this.settings.latitude.value),
      lon: Number(this.settings.longitude.value),
      zone: this.settings.zone.value,
      name: ""
    };
  }

  open() {
    this.saved = this.currentSaved();
    this.draft = locationDraft(this.saved);
    this.search.value = "";
    this.hideResults();
    this.setStatus("");
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
    this.search.focus({preventScroll: true});
  }

  cancel() {
    this.draft = cancelLocation(this.saved || this.currentSaved());
    this.hideResults();
    this.setStatus("");
    if (this.dialog.open) this.dialog.close();
  }

  confirm() {
    const next = confirmLocation(this.draft);
    const moved = next.lat !== Number(this.settings.latitude.value) ||
      next.lon !== Number(this.settings.longitude.value);
    this.settings.latitude.setValue(next.lat);
    this.settings.longitude.setValue(next.lon);
    this.settings.latitude.save();
    this.settings.longitude.save();
    if (moved) {
      this.settings.chartDatum.setValue("");
      this.settings.chartDatum.save();
    }
    this.settings.applyZone(next.zone);
    this.settings.refreshLocationRow();
    this.settings.container.dispatchEvent(new Event("change", {bubbles: true}));
    this.hideResults();
    if (this.dialog.open) this.dialog.close();
  }

  locate() {
    this.setStatus("Finding your location…");
    if (!navigator.geolocation) {
      this.setStatus("Location is not available on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (!this.dialog.open) return;
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || this.draft.zone;
      this.draft = previewLocation(this.draft, coords.latitude, coords.longitude, {zone, name: ""});
      this.setStatus("");
      this.render();
    }, () => {
      this.setStatus("Location permission denied. The previous pin is unchanged.");
    });
  }

  queueSearch() {
    clearTimeout(this.searchTimer);
    const query = this.search.value.trim();
    if (query.length < 2) {
      this.hideResults();
      this.setStatus("");
      return;
    }
    this.searchTimer = setTimeout(() => this.searchCities(query), 280);
  }

  async searchCities(query) {
    this.searchAbort?.abort();
    this.searchAbort = new AbortController();
    this.setStatus("Searching…");
    try {
      const url = "https://geocoding-api.open-meteo.com/v1/search?" + new URLSearchParams({
        name: query, count: "5"
      });
      const response = await fetch(url, {signal: this.searchAbort.signal, credentials: "omit"});
      if (!response.ok) throw new Error(String(response.status));
      const payload = await response.json();
      const results = Array.isArray(payload.results) ? payload.results : [];
      this.showResults(results);
      this.setStatus(results.length ? "" : "No cities found.");
    } catch (error) {
      if (error.name === "AbortError") return;
      this.hideResults();
      this.setStatus("Search failed. Try again.");
    }
  }

  showResults(results) {
    this.results.replaceChildren();
    for (const place of results) {
      const button = document.createElement("button");
      button.type = "button";
      const region = [place.admin1, place.country].filter(Boolean).join(", ");
      button.textContent = region ? `${place.name} · ${region}` : place.name;
      button.onclick = () => {
        this.draft = previewLocation(this.draft, place.latitude, place.longitude, {
          zone: place.timezone || this.draft.zone,
          name: place.name
        });
        this.search.value = place.name;
        this.hideResults();
        this.setStatus("");
        this.render();
      };
      this.results.append(button);
    }
    this.results.hidden = results.length === 0;
  }

  hideResults() {
    this.results.hidden = true;
    this.results.replaceChildren();
  }

  setStatus(message) {
    this.status.textContent = message;
    this.status.hidden = !message;
  }

  pointerDown(event) {
    if (event.button) return;
    this.map.setPointerCapture(event.pointerId);
    this.dragging = true;
    this.pick(event);
  }

  pointerMove(event) {
    if (this.dragging) this.pick(event);
  }

  pointerUp(event) {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.map.hasPointerCapture?.(event.pointerId))
      this.map.releasePointerCapture(event.pointerId);
  }

  pick(event) {
    const box = this.svg.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = (event.clientX - box.left) / box.width * WORLD_MAP.width;
    const y = (event.clientY - box.top) / box.height * WORLD_MAP.height;
    const point = unprojectMap(
      Math.max(0, Math.min(WORLD_MAP.width, x)),
      Math.max(0, Math.min(WORLD_MAP.height, y))
    );
    this.draft = previewLocation(this.draft, point.lat, point.lon, {name: ""});
    this.render();
  }

  render() {
    const {lat, lon, zone} = this.draft;
    const point = projectMap(lat, lon);
    const left = Math.max(5, Math.min(95, point.x / WORLD_MAP.width * 100));
    const top = Math.max(4, Math.min(96, point.y / WORLD_MAP.height * 100));
    this.pin.style.left = left + "%";
    this.pin.style.top = top + "%";
    this.guide.style.top = top + "%";
    this.tooltip.textContent = formatMapLocation(lat, lon, zone);
    this.tooltip.classList.toggle("flip-x", left > 55);
    this.tooltip.classList.toggle("flip-y", top < 18);
    this.tooltip.style.left = left + "%";
    this.tooltip.style.top = top + "%";
  }
}
