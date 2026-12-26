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
    this.pointer = null;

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
      if (event.target !== this.dialog) return;
      const box = this.dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) this.cancel();
    });
    this.search.addEventListener("input", () => this.queueSearch());
    this.search.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault();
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
    this.clearPending();
    this.saved = this.currentSaved();
    this.draft = locationDraft(this.saved);
    this.search.value = "";
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
    this.search.focus({preventScroll: true});
  }

  cancel() {
    this.clearPending();
    this.draft = cancelLocation(this.saved || this.currentSaved());
    this.pointer = null;
    if (this.dialog.open) this.dialog.close();
  }

  confirm() {
    if (!this.draft.dirty) return this.cancel();
    this.clearPending();
    const next = confirmLocation(this.draft);
    if (this.settings.geolocation.value) {
      this.settings.geolocation.setValue(false);
      this.settings.geolocation.save();
    }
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
    this.pointer = null;
    if (this.dialog.open) this.dialog.close();
  }

  clearPending() {
    clearTimeout(this.searchTimer);
    this.searchAbort?.abort();
    this.searchAbort = null;
    this.locationRequest = null;
    this.hideResults();
    this.setStatus("");
  }

  locate() {
    this.clearPending();
    const request = this.locationRequest = {};
    this.setStatus("Finding your location…");
    if (!navigator.geolocation) {
      this.setStatus("Location is not available on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (this.locationRequest !== request) return;
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || this.draft.zone;
      this.search.value = "";
      this.draft = previewLocation(this.draft, coords.latitude, coords.longitude, {zone, name: ""});
      this.setStatus("");
      this.render();
    }, () => {
      if (this.locationRequest !== request) return;
      this.setStatus("Location permission denied. The previous pin is unchanged.");
    });
  }

  queueSearch() {
    this.clearPending();
    const query = this.search.value.trim();
    if (query.length < 2) return;
    this.searchTimer = setTimeout(() => this.searchCities(query), 280);
  }

  async searchCities(query) {
    this.searchAbort = new AbortController();
    const {signal} = this.searchAbort;
    this.setStatus("Searching…");
    try {
      const url = "https://geocoding-api.open-meteo.com/v1/search?" + new URLSearchParams({
        name: query, count: "5"
      });
      const response = await fetch(url, {signal, credentials: "omit"});
      if (!response.ok) throw new Error(String(response.status));
      const payload = await response.json();
      if (signal.aborted) return;
      const results = Array.isArray(payload.results) ? payload.results : [];
      this.showResults(results);
      this.setStatus(results.length ? "" : "No cities found.");
    } catch (error) {
      if (signal.aborted || error.name === "AbortError") return;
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
    if (event.button || this.pointer != null) return;
    this.clearPending();
    this.search.value = "";
    this.map.setPointerCapture(event.pointerId);
    this.pointer = event.pointerId;
    this.pick(event);
  }

  pointerMove(event) {
    if (this.pointer === event.pointerId) this.pick(event);
  }

  pointerUp(event) {
    if (this.pointer !== event.pointerId) return;
    this.pointer = null;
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
    const left = point.x / WORLD_MAP.width * 100;
    const top = point.y / WORLD_MAP.height * 100;
    this.pin.style.left = left + "%";
    this.pin.style.top = top + "%";
    this.guide.style.top = top + "%";
    this.tooltip.textContent = formatMapLocation(lat, lon, zone);
    this.tooltip.classList.toggle("flip-x", left > 50);
    this.tooltip.classList.toggle("flip-y", top < 18);
    this.tooltip.style.left = left + "%";
    this.tooltip.style.top = Math.min(80, top) + "%";
  }
}
