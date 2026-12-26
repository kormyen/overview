"use strict";

class CitySearch {
  constructor(container, choose) {
    this.container = container;
    this.choose = choose;
    this.input = container.querySelector("#locationSearch");
    this.status = container.querySelector("#locationStatus");
    this.results = container.querySelector("#locationResults");
    this.input.addEventListener("input", () => {
      this.cancel();
      const query = this.input.value.trim();
      if (query.length >= 2) this.timer = setTimeout(() => this.search(query), 280);
    });
    container.addEventListener("keydown", event => {
      if (event.isComposing) return;
      const first = this.results.firstElementChild;
      if (event.key === "Escape" && this.input.value) {
        event.preventDefault();
        this.clear();
        this.input.focus();
      } else if (event.key === "Enter" && event.target === this.input && first) {
        event.preventDefault();
        first.click();
      } else if (event.key === "ArrowDown" && first) {
        event.preventDefault();
        (event.target === this.input ? first : event.target.nextElementSibling || first).focus();
      } else if (event.key === "ArrowUp" && event.target !== this.input) {
        event.preventDefault();
        (event.target.previousElementSibling || this.input).focus();
      }
    });
  }

  cancel() {
    clearTimeout(this.timer);
    this.request?.abort();
    this.request = null;
    this.results.replaceChildren();
    this.status.textContent = "";
  }

  clear() {
    this.cancel();
    this.input.value = "";
  }

  async search(query) {
    this.request = new AbortController();
    const {signal} = this.request;
    this.status.textContent = "Searching\u2026";
    try {
      const params = new URLSearchParams({name: query, count: "5"});
      const response = await fetch("https://geocoding-api.open-meteo.com/v1/search?" + params,
        {signal, credentials: "omit"});
      if (!response.ok) throw new Error(String(response.status));
      const payload = await response.json();
      if (signal.aborted) return;
      for (const place of payload.results || []) {
        const {name, latitude, longitude, admin1, country} = place;
        if (!name || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
            !Number.isFinite(longitude) || Math.abs(longitude) > 180) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "overview-button";
        button.textContent = name;
        const region = document.createElement("small");
        region.textContent = [admin1, country].filter(Boolean).join(", ");
        button.append(region);
        button.addEventListener("click", event => {
          // The Settings container normally reopens its dialog on a click.
          event.stopPropagation();
          this.choose(place);
        });
        this.results.append(button);
      }
      this.status.textContent = this.results.childElementCount ? "" : "No cities found.";
    } catch {
      if (!signal.aborted) this.status.textContent = "Search failed. Try again.";
    }
  }
}
