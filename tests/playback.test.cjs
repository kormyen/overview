const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const day = 86400000;

function loadInputScripts(ctx) {
  for (const file of ["playback", "rolling", "readout", "input", "draw/blur"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx, {filename: file});
  }
}

function player(debug, reduced = false, halfWidth = 180, rulerCenter = halfWidth, animationPaused = false) {
  let t = 0;
  const elements = new Map();
  function getElementById(id) {
    if (!elements.has(id))
      elements.set(id, {
        classList: { add() {}, remove() {} },
        setAttribute() {},
        getAttribute() { return "false"; },
        setPointerCapture() {},
        getBoundingClientRect() { return {top: 358, height: 44, width: 186}; },
        addEventListener(name, fn) {
          this["on" + name] = fn;
        }
      });
    return elements.get(id);
  }
  const ctx = vm.createContext({
    DAY_MS: day,
    performance: { now: () => t },
    matchMedia: () => ({ matches: reduced }),
    settings: { container: getElementById("settings") },
    window: getElementById("window"),
    document: { getElementById, addEventListener() {} },
    setTimeout() {},
    clearTimeout() {}
  });
  loadInputScripts(ctx);
  const timeData = { offset: 0 };
  const canvas = getElementById("overview");
  const fades = [];
  getElementById("timeFade").animate = (frames, options) => {
    const animation = {frames, options, cancel() { this.cancelled = true; }};
    fades.push(animation);
    return animation;
  };
  ctx.getComputedStyle = () => ({opacity: "0.5"});
  const view = {canvas, timeData, debug, animationPaused,
    dial: {rulerCenter, x: halfWidth, y: 320, height: 640, deadZone: 24, radius: 150, swipeTop: 452},
    refresh() {}};
  const input = new ctx.Input(view);
  return {
    fades, ctx, view,
    get rate() { return timeData.travelRate; },
    get blur() { return timeData.spinBlur; },
    get trail() { return timeData.trail; },
    pointer(type, x, y, id = 1, pointerType = "touch") {
      canvas["onpointer" + type]({type: "pointer" + type, clientX: halfWidth + x, clientY: 320 + y,
        button: 0, isPrimary: id === 1, pointerId: id, pointerType});
    },
    guide(alpha = false, marker, arcs = []) {
      const paths = [];
      let path;
      input.drawGuide({
        save() {}, restore() {}, translate() {}, rotate() {}, setLineDash() {},
        beginPath() { path = []; },
        moveTo(x, y) { path.push([x,y]); },
        lineTo(x, y) { path.push([x,y]); },
        arc(x,y,r,...angles) { path.push([x,y,r]); if (!x && !y) arcs.push(angles); },
        stroke() {
          if (alpha === "gold") {
            if (this.strokeStyle === "#ffcc73") paths.push(path);
          } else paths.push(alpha ? this.globalAlpha : path);
        }
      }, marker);
      return paths;
    },
    press(id) {
      getElementById(id).onclick();
    },
    at(ms) {
      t = ms;
      input.advance(t);
      return timeData.offset;
    }
  };
}

function mapPlayer(reduced = false) {
  const p = player(null, reduced);
  const {ctx, view} = p;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data/earth/globe.js"), "utf8"), ctx);
  ctx.readViewMode = () => "map";
  ctx.releaseTimezone = () => "UTC";
  ctx.wallTime = date => date;
  ctx.localStorage = new Map();
  ctx.localStorage.setItem = ctx.localStorage.set;
  ctx.CustomEvent = CustomEvent;
  ctx.window.dispatchEvent = () => {};
  ctx.state = {mode: "clock"};
  ctx.globals = {MODE_SETTINGS: "settings"};
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/settings/settings.js"), "utf8"), ctx);
  Object.assign(ctx.settings, new ctx.Settings());
  view.dial.globeRadius = 150;
  view.location = {lat: 0, lon: 179};
  const setting = value => ({value, setValue(next) { this.value = next; }, save() { this.saved = this.value; }});
  Object.assign(ctx.settings, {
    quality: "Automatic",
    latitude: setting(0), longitude: setting(179), zone: setting("UTC"),
    geolocation: setting(true), chartDatum: setting("1.94"),
    selectZone(name) { this.zone.value = name; }
  });
  return p;
}

test("panels block page zoom and allow single-finger scrolling", () => {
  const {ctx} = player();
  for (const id of ["timeline", "settingsDialog", "debugPanel"]) {
    const panel = ctx.document.getElementById(id);
    let prevented = 0;
    const preventDefault = () => prevented++;
    panel.ontouchstart({touches: [{}], preventDefault});
    assert.equal(prevented, 0);
    panel.ontouchstart({touches: [{}, {}], preventDefault});
    assert.equal(prevented, 1);
    panel.ongesturestart({preventDefault});
    assert.equal(prevented, 2);
  }
});

test("city search crosses the date line by the short route and only saves the destination", () => {
  const p = mapPlayer();
  const {settings, localStorage} = p.ctx;
  p.view.timeData.offset = day;
  settings.onCitySelected({name: "Apia", latitude: -13.83, longitude: -171.75, timezone: "Pacific/Apia"});
  assert.equal(settings.geolocation.saved, false);
  assert.equal(settings.chartDatum.saved, "");
  assert.equal(localStorage.get("settingCity"), "Apia");
  assert.equal(localStorage.get("settingZone"), "Pacific/Apia");
  assert.equal(p.at(200), day);
  const {lat, lon} = p.view.globePreview;
  assert.ok(lat < 0 && lat > -13.83 && lon < -171.75 && lon >= -180);
  assert.equal(settings.longitude.saved, -171.75);
  p.at(1200);
  assert.equal(p.view.globePreview, null);
  assert.equal(settings.latitude.saved, -13.83);
  assert.equal(localStorage.get("settingZone"), "Pacific/Apia");
});

test("westward travel from Auckland to London winds back through NZ daylight time", () => {
  const p = mapPlayer();
  p.view.location = {lat: -36.85, lon: 174.76};
  p.ctx.settings.zone.value = "Pacific/Auckland";
  p.ctx.wallTime = (date, zone) => new Date(+date + (zone === "Pacific/Auckland" ? 13 : 0) * 3600000);
  p.ctx.settings.onCitySelected({name: "London", latitude: 51.5, longitude: -.12, timezone: "Europe/London"});
  p.at(550);
  assert.equal(p.view.globePreview.solarOffset, 390);
  assert.ok(p.view.globePreview.lon > 87 && p.view.globePreview.lon < 88);
  p.at(1100);
  assert.equal(p.view.globePreview, null);
});

test("only Map animates a city selection when system Reduce Motion is on", () => {
  for (const mode of ["map", "clock"]) {
    const p = mapPlayer(true);
    p.ctx.readViewMode = () => mode;
    p.ctx.settings.onCitySelected({name: "London", latitude: 51.5, longitude: -.12, timezone: "Europe/London"});
    p.at(100);
    assert.equal(!!p.view.globePreview, mode === "map");
    p.at(1500);
    assert.equal(p.view.globePreview, null);
    assert.equal(p.ctx.settings.latitude.saved, 51.5);
    assert.equal(p.ctx.settings.zone.value, "Europe/London");
  }
});

test("pinching in place and cancelled pans preserve GPS, coordinates and chart datum", () => {
  const p = mapPlayer(true);
  p.pointer("down", -20, 0);
  p.pointer("down", 20, 0, 2);
  p.pointer("move", -40, 0);
  p.pointer("move", 40, 0, 2);
  p.pointer("up", 40, 0, 2);
  p.pointer("up", -40, 0);
  assert.equal(p.view.globeZoom, 2);
  p.pointer("down", 0, 0);
  p.pointer("move", -30, 0);
  p.pointer("cancel", 0, 0);
  assert.equal(p.view.globePreview, null);
  assert.equal(p.ctx.settings.geolocation.value, true);
  assert.equal(p.ctx.settings.chartDatum.value, "1.94");
  assert.equal(p.ctx.settings.longitude.saved, undefined);
});

test("a globe drag uses the final civil zone immediately, including daylight saving and date changes", () => {
  const p = mapPlayer();
  const {ctx, view} = p;
  ctx.Date = Date;
  for (const file of ["earth/timezones", "earth/timezone", "time/timegregorian"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/data", file + ".js"), "utf8"), ctx);
  view.location = {lat:-36.85, lon:174.76};
  ctx.settings.zone.value = "Pacific/Auckland";
  p.pointer("down", 0, 0);
  p.pointer("move", -1, -3);
  assert.equal(view.globePreview.zone, "Pacific/Auckland");
  p.pointer("move", -76.48, -8.9);
  const preview = view.globePreview;
  assert.equal(preview.zone, "Etc/GMT+10");
  assert.equal(preview.solarOffset, undefined);
  assert.equal(ctx.settings.zone.value, "Pacific/Auckland");
  const instant = new Date("2026-12-23T12:04:00Z");
  assert.equal(ctx.wallTime(instant, ctx.settings.zone.value).getUTCDate(), 24);
  assert.equal(ctx.wallTime(instant, preview.zone).getUTCDate(), 23);
  p.at(300);
  p.pointer("up", -76.48, -8.9);
  assert.equal(view.globePreview, null);
  assert.equal(ctx.settings.zone.value, preview.zone);
  assert.equal(ctx.settings.longitude.saved, preview.lon);
  p.at(900);
  assert.equal(ctx.settings.zone.value, preview.zone);
});

test("coasting crosses zones before the final location is saved", () => {
  const p = mapPlayer();
  p.ctx.releaseTimezone = (_, lon) => lon < -160 ? "Etc/GMT+11" : "Etc/GMT+10";
  p.pointer("down", 0, 0);
  p.pointer("move", -8, 0);
  p.at(40);
  p.pointer("move", -16, 0);
  p.pointer("up", -16, 0);
  assert.equal(p.view.globePreview.zone, "Etc/GMT+11");
  p.at(400);
  for (let t = 416; t < 640; t += 16) p.at(t);
  assert.equal(p.view.globePreview.zone, "Etc/GMT+10");
  assert.equal(p.ctx.settings.zone.value, "UTC");
  for (let t = 640; t < 1400; t += 16) p.at(t);
  assert.equal(p.view.globePreview, null);
  assert.equal(p.ctx.settings.zone.value, "Etc/GMT+10");
});

test("a drag uses the same rounded grid coordinates at a time zone boundary", () => {
  const p = mapPlayer(true);
  p.ctx.releaseTimezone = (_, lon) => lon >= 175 ? "Pacific/Auckland" : "UTC";
  p.pointer("down", 0, 0);
  p.pointer("move", 8.00004, 0);
  assert.equal(p.view.globePreview.zone, "Pacific/Auckland");
  p.pointer("up", 8.00004, 0);
  assert.equal(p.ctx.settings.longitude.saved, 175);
  assert.equal(p.ctx.settings.zone.value, "Pacific/Auckland");
});

test("tapping to stop a coast across the date line saves the visible longitude", () => {
  const p = mapPlayer();
  p.pointer("down", 0, 0);
  p.pointer("move", -8, 0);
  p.at(40);
  p.pointer("move", -16, 0);
  p.pointer("up", -16, 0);
  p.at(72);
  const visible = p.view.globePreview.lon;
  assert.equal(p.view.globePreview.zone, "UTC");
  assert.equal(p.view.globePreview.solarOffset, undefined);
  assert.ok(visible > -173 && visible < -160);
  p.pointer("down", 0, 0);
  p.pointer("up", 0, 0);
  p.at(700);
  assert.equal(p.ctx.settings.longitude.saved, Math.round(visible * 1e4) / 1e4);
  assert.equal(p.ctx.settings.geolocation.saved, false);
});

test("static day steps and Now fade once per destination without travel or blur", () => {
  const p = player(null, false, 180, 180, true);
  p.press("nextDay");
  p.press("nextDay");
  assert.equal(p.fades.length, 1);
  assert.equal(p.fades[0].options.duration, 120);
  assert.equal(p.at(90), 0);
  p.fades[0].onfinish();
  assert.equal(p.at(125), 2 * day);
  assert.equal(p.fades[1].options.duration, 180);
  assert.deepEqual([p.rate, p.blur, p.trail], [0, 0, 0]);
  p.press("previousDay");
  assert.ok(p.fades[1].cancelled);
  assert.equal(p.fades[2].frames.opacity[0], .5);
  p.fades[2].onfinish();
  assert.equal(p.at(260), day);
  p.fades[3].onfinish();
  p.press("now");
  assert.equal(p.at(350), day);
  p.fades[4].onfinish();
  assert.equal(p.at(390), 0);
  assert.deepEqual([p.rate, p.blur, p.trail], [0, 0, 0]);
});

test("dragging cancels pending static travel and ignores a late fade callback", () => {
  const p = player(null, false, 180, 180, true);
  p.press("nextDay");
  const finish = p.fades[0].onfinish;
  p.pointer("down", 0, -100);
  assert.ok(p.fades[0].cancelled);
  finish();
  assert.equal(p.at(150), 0);
  p.pointer("move", 100, 0);
  assert.notEqual(p.at(170), 0);
  assert.equal(p.fades.length, 1);
});

test("system Reduce Motion does not suppress the static fade", () => {
  const p = player(null, true, 180, 180, true);
  p.press("nextDay");
  assert.equal(p.at(0), 0);
  assert.equal(p.fades.length, 1);
  p.fades[0].onfinish();
  assert.equal(p.at(125), day);
});

test("a 24-hour step eases in and out over one second in either direction", () => {
  const p = player();
  p.press("nextDay");
  assert.equal(p.at(250), day * 0.15625);
  assert.equal(p.at(500), day / 2);
  assert.equal(p.at(750), day * 0.84375);
  assert.equal(p.at(1000), day);
  p.press("previousDay");
  assert.equal(p.at(1500), day / 2);
  assert.equal(p.at(2000), 0);
});

test("repeated steps retain the destination and Now cancels a jump", () => {
  const p = player();
  p.press("nextDay");
  p.at(400);
  p.press("nextDay");
  assert.equal(p.at(1400), day * 2);
  p.press("previousDay");
  p.at(1800);
  p.press("now");
  assert.equal(p.at(3000), 0);
});

test("Now eases back from either direction and stays on live time", () => {
  for (const direction of [-1, 1]) {
    const p = player();
    p.press(direction < 0 ? "previousDay" : "nextDay");
    assert.equal(p.at(1000), direction * day);
    p.press("now");
    assert.equal(p.at(1250), direction * day * .84375);
    assert.equal(p.at(1500), direction * day / 2);
    assert.equal(p.at(2000), 0);
    assert.equal(p.blur, 0);
    assert.equal(p.at(3000), 0);
  }
});

test("Now animates with system Reduce Motion on", () => {
  const p = player(null, true);
  p.press("nextDay");
  assert.equal(p.at(1000), day);
  p.press("now");
  assert.ok(p.at(1500) > 0);
  assert.equal(p.at(2000), 0);
});

test("timeline durations have a half-second floor and scale after a year", () => {
  const ctx = vm.createContext({DAY_MS: day});
  loadInputScripts(ctx);
  for (const [days, ms] of [[0.1,500], [7,1000], [365,1000], [730.5,2000], [1095.75,3000]])
    assert.equal(ctx.eventDuration(days * day), ms);
});

test("timeline slows down for eclipse ingress and lands at the selected instant", () => {
  const ctx = vm.createContext({DAY_MS: day});
  loadInputScripts(ctx);
  const jump = {from: 0, target: 730 * day, approach: 730 * day - 3600000};
  assert.equal(ctx.jumpOffset(jump, 0), 0);
  assert.equal(ctx.jumpOffset(jump, .4), jump.approach);
  assert.equal(ctx.jumpOffset(jump, .7), jump.target - 1800000);
  assert.equal(ctx.jumpOffset(jump, 1), jump.target);
});

test("dial tracks multiple turns across the angle boundary and stops on release", () => {
  const p = player();
  p.pointer("down", 0, -100);
  for (let i = 0; i < 2; i++) {
    p.pointer("move", 100, 0);
    assert.equal(p.at(10 + 100*i), (i + .25) * day);
    p.pointer("move", 0, 100);
    p.pointer("move", -100, 0);
    p.pointer("move", 0, -100);
    assert.equal(p.at(80 + 100*i), (i + 1) * day);
  }
  assert.equal(p.at(500), 2 * day);
  p.pointer("up", -100, 0);
  assert.equal(p.at(520), 1.75 * day);
  assert.equal(p.at(3000), 1.75 * day);
});

test("radial motion, crossing the centre and extra fingers do not spin the clock", () => {
  const p = player();
  p.pointer("down", 100, 0);
  p.pointer("move", 100, 2);
  p.pointer("move", 60, 0);
  p.pointer("move", -90, 0);
  p.pointer("move", 0, 0);
  p.pointer("move", 0, 120);
  p.pointer("move", -100, 0, 2);
  assert.equal(p.at(30), 0);
  p.pointer("move", 100, 0);
  p.pointer("cancel", 0, 0);
  p.pointer("move", 0, -100);
  assert.equal(p.at(60), -day / 4);
});

test("debug dial turns change preview time only", () => {
  let turns = 0;
  const p = player({active: true, toggle: {}, rotate(delta) { turns += delta; }});
  p.pointer("down", 0, -110);
  p.pointer("move", 110, 0);
  assert.equal(turns, .25);
  assert.equal(p.at(16), 0);
  assert.equal(p.rate, day / 4 / 16);
  p.pointer("up", 0, -110);
  assert.equal(turns, 0);
  assert.equal(p.at(32), 0);
  assert.equal(p.rate, -day / 4 / 16);
  assert.equal(p.at(48), 0);
  assert.equal(p.rate, 0);
});

test("Labs swipes report rendering speed without advancing the live clock", () => {
  const p = player({active: true, toggle: {}, rotate() {}});
  p.pointer("down", 0, 180);
  p.pointer("move", -100, 180);
  assert.equal(p.at(20), 0);
  assert.equal(p.rate, -36000);
  p.pointer("up", -100, 180);
  assert.equal(p.at(40), 0);
  assert.equal(p.rate, 0);
});

test("horizontal drag below the dial accelerates time, coasts and stops on touch", () => {
  for (const sign of [-1, 1]) {
    const p = player();
    p.pointer("down", 0, 180);
    p.pointer("move", sign * 100, 60);
    assert.equal(p.at(20), sign * 720000);
    p.pointer("up", sign * 100, 60);
    const coast = p.at(40);
    assert.ok(sign * coast > 720000);
    const next = p.at(60);
    assert.ok(Math.abs(next - coast) < 720000);
    p.pointer("down", 100, 0);
    assert.equal(p.at(80), next);
  }
});

test("a turn stays radial below the dial and a cancelled swipe has no inertia", () => {
  const p = player();
  p.pointer("down", 100, 0);
  p.pointer("up", 0, 180);
  assert.equal(p.at(16), day / 4);
  p.pointer("down", 0, 180);
  p.pointer("move", 110, 180);
  const paused = p.at(32);
  p.pointer("cancel", 110, 180);
  assert.equal(p.at(100), paused);
});

test("the lower ruler tracks speed and reverses at the touch origin", () => {
  const p = player();
  const cursor = () => p.guide().at(-1)[0][0];
  p.pointer("down", 0, 160);
  assert.deepEqual(p.guide(), []);
  p.pointer("move", 24, 170);
  const slow = cursor();
  assert.ok(slow > 0);
  assert.deepEqual(p.guide().find(path => path.length === 1), [[24,-118,19]]);
  p.pointer("move", 110, 175);
  assert.ok(cursor() > 90 && cursor() < 180);
  p.pointer("move", -150, 210);
  assert.ok(cursor() < 0);
  p.pointer("move", 0, 160);
  assert.ok(!p.guide().some(path => path[0][1] === -7));
  p.pointer("up", 0, 160);
  assert.deepEqual(p.guide(), []);
});

test("one gold marker follows displacement and eases back to centre on release", () => {
  const p = player();
  const gold = () => p.guide("gold");
  p.pointer("down", -60, 180);
  p.pointer("move", 20, 180);
  p.at(500);
  assert.deepEqual(gold(), [[[80,-8],[80,8]]]);
  p.pointer("move", -100, 180);
  assert.deepEqual(gold(), [[[-40,-8],[-40,8]]]);
  p.pointer("up", -100, 180);
  p.at(750);
  assert.deepEqual(gold(), [[[-20,-8],[-20,8]]]);
});

test("the extended ruler fades before both edges, including highlighted ticks", () => {
  const p = player();
  p.pointer("down", -80, 180);
  p.pointer("move", 65, 200);
  p.at(500);
  const lines = p.guide().filter(path => path.length === 2);
  assert.ok(lines.every(([a, b]) => a[0] === b[0]));
  assert.ok(lines.every(([a, b]) => a[1] === -b[1]));
  assert.deepEqual(p.guide().at(-2), [[65, -88, 19]]);
  const alpha = p.guide(true);
  for (const sign of [-1, 1]) {
    const ticks = lines.slice(0, -1).flatMap(([[x]], i) => x * sign > 90 ? [alpha[i]] : []);
    assert.ok(ticks.length > 4);
    if (sign < 0) ticks.reverse();
    assert.ok(ticks.at(-1) < ticks.at(-5) && ticks.at(-1) < .08);
    assert.ok(lines.every(([[x]]) => x * sign < 180));
  }
  p.pointer("move", 65, 314);
  assert.deepEqual(p.guide().at(-2), [[65, 26, 19]]);
  p.pointer("move", 65, 288);
  assert.equal(p.guide().at(-2).length, 1);
});

test("landscape ruler stays in the left column and reaches full speed at its edge", () => {
  const p = player(undefined, false, 600, 180);
  p.pointer("down", -420, 180);
  p.pointer("move", -240, 180);
  assert.equal(p.at(20), 30 * day * .02);
  // Hidden controls still anchor the guide at y=380, with the pointer at y=500.
  assert.equal(p.guide().at(-2)[0][1], 120);
  p.pointer("move", 300, 180);
  p.at(500);
  for (const [[x, , radius = 0]] of p.guide()) assert.ok(Math.abs(x) + radius <= 180);
  assert.equal(p.guide("gold")[0][0][0], 178);
});

test("fast dial turns stay clear while day jumps retain the blue trail", () => {
  const p = player();
  p.pointer("down", 100, 0);
  p.pointer("move", 0, 100);
  p.at(16);
  assert.ok(p.rate > 12000);
  assert.equal(p.trail, 0);
  assert.equal(p.blur, 0);
  p.pointer("up", 0, 100);
  p.press("nextDay");
  p.at(516);
  assert.ok(p.trail > 0 && p.blur > 0);
});

test("jump blur follows speed and direction and clears at both ends", () => {
  const ctx = vm.createContext({DAY_MS: day});
  loadInputScripts(ctx);
  const jump = {from: 0, target: day, duration: 1000};
  const blur = (f, target = day) => ctx.jumpBlur({...jump, target}, f);
  assert.equal(blur(0), 0);
  assert.equal(blur(1), 0);
  assert.ok(blur(.1) > .2);
  assert.ok(blur(.1) < blur(.5));
  assert.ok(blur(.5) > .75);
  assert.equal(blur(.5, -day), -blur(.5));
  assert.ok(blur(.5, 365 * day) > blur(.5));
  const eclipse = {...jump, target: 365 * day, approach: 365 * day - 3600000};
  assert.ok(ctx.jumpBlur(eclipse, .2) > .95);
  assert.equal(ctx.jumpBlur(eclipse, .4), 0);
  assert.ok(ctx.jumpBlur(eclipse, .7) < .2);
  assert.equal(ctx.jumpBlur(eclipse, 1), 0);
});

test("both ends of the ruler stop at 30 days per second on all screens", () => {
  for (const half of [160, 195, 600, 1440]) {
    for (const sign of [-1, 1]) {
      const p = player(undefined, false, half);
      p.pointer("down", -sign * 20, 180);
      p.pointer("move", sign * half, 180);
      assert.equal(p.at(20), sign * 30 * day * .02);
    }
  }
});

test("the outer ruler accelerates in both directions and slows when pulled back", () => {
  for (const sign of [-1, 1]) {
    const p = player();
    p.pointer("down", 0, 180);
    const rate = (x, t) => {
      p.pointer("move", sign * x, 180);
      p.at(t);
      return sign * p.rate;
    };
    assert.equal(rate(120, 20), 120 * 120 * 3.6);
    const midway = rate(153, 40);
    const edge = rate(177, 60);
    assert.ok(midway > 6 * day / 1000 && midway < edge);
    assert.equal(edge, 30 * day / 1000);
    assert.equal(rate(100, 80), 36000);
    rate(177, 100);
    p.pointer("up", sign * 177, 180);
    p.at(150);
    p.at(170);
    assert.ok(sign * p.rate > 0 && sign * p.rate < edge * .5);
  }
});

test("horizontal swipes stay sharp for the first day, then blur only at high speed", () => {
  for (const sign of [-1, 1]) {
    const p = player(undefined, false, 400);
    p.pointer("down", 0, 180);
    p.pointer("move", sign * 240, 180);
    for (let t = 50; t <= 400; t += 50) {
      assert.ok(Math.abs(p.at(t)) < day);
      assert.equal(Math.abs(p.blur), 0);
      assert.equal(p.trail, 0);
    }
    p.at(500);
    const onset = Math.abs(p.blur);
    for (let t = 550; t <= 800; t += 50) p.at(t);
    assert.ok(onset > 0 && onset < sign * p.blur);
    assert.ok(Math.abs(p.blur) <= .55);
    p.pointer("move", sign * 150, 180);
    p.at(850);
    assert.equal(Math.abs(p.blur), 0);
    assert.equal(p.trail, 0);
    p.pointer("up", sign * 240, 180);
    p.at(900);
    const peak = sign * p.blur;
    p.at(950);
    assert.ok(sign * p.blur > 0 && sign * p.blur < peak);
    p.pointer("down", 100, 0);
    p.at(1000);
    assert.equal(p.blur, 0);
  }
});

test("system Reduce Motion does not disable swipe blur", () => {
  const p = player(undefined, true);
  p.pointer("down", 0, 180);
  p.pointer("move", 240, 180);
  for (let t = 50; t <= 800; t += 50) assert.ok(p.at(t) > 0);
  assert.notEqual(p.blur, 0);
});

test("the time marker gets a dashed spoke without a second angle arc", () => {
  const p = player();
  const marker = {angle: 0, distance: 103};
  p.pointer("down", 100, 0);
  assert.deepEqual(p.guide(false, marker), []);
  p.pointer("move", 0, 100);
  p.at(500);
  const [spoke, ...rest] = p.guide(false, marker);
  assert.deepEqual(spoke, [[0, 0], [103, 0]]);
  assert.deepEqual(rest[0], [[0, 0, 12]]);
  assert.deepEqual(rest.slice(1), p.guide());
  assert.equal(p.guide(true, marker)[0], .225);
  p.pointer("move", -100, 0);
  assert.deepEqual(p.guide(false, marker), []);
});

test("aligned drags omit both angle guides, including across the angle wrap", () => {
  const p = player();
  p.pointer("down", 90, 0);
  p.pointer("move", 100, 0);
  p.at(500);
  for (const degrees of [0, 10, -10, 350, -350]) {
    assert.deepEqual(p.guide(false, {angle: degrees * Math.PI / 180, distance: 103}), p.guide());
  }
  const mid = p.guide(true, {angle: Math.PI / 12, distance: 103});
  assert.ok(mid[0] > 0 && mid[0] < .45 && mid[1] > 0 && mid[1] < .8);
});

test("the angle arc keeps its radius as the finger moves in and out", () => {
  const p = player();
  const marker = {angle: Math.PI / 2, distance: 103};
  p.pointer("down", 100, 0);
  for (const radius of [80, 35, 25, 120]) {
    p.pointer("move", radius, 0);
    assert.deepEqual(p.guide(false, marker)[1], [[0, 0, 12]]);
  }
});

test("the arc follows the marker across the angle wrap in both directions", () => {
  for (const sign of [-1, 1]) {
    const p = player();
    p.pointer("down", 100, 0);
    for (const [x, y, angle] of [[110, 0, 0], [0, sign * 100, sign * Math.PI / 2], [-80, sign * 80, sign * 3 * Math.PI / 4]]) {
      p.pointer("move", x, y);
      const arcs = [];
      p.guide(false, {angle: angle + sign * Math.PI / 3 + 2 * Math.PI, distance: 103}, arcs);
      assert.equal(arcs.length, 1);
      const [start, end, reverse] = arcs[0];
      assert.equal(start, 0);
      assert.ok(Math.abs(end - sign * Math.PI / 3) < 1e-10);
      assert.equal(reverse, sign < 0);
    }
  }
});

test("long drags show the touch line without a starting line", () => {
  const p = player();
  p.pointer("down", 100, 0);
  p.pointer("move", 0, 300);
  p.at(500);
  const paths = p.guide();
  assert.equal(paths.length, 4);
  assert.deepEqual(paths[0], [[0, 0], [276, 0]]);
});

test("turning back to the start adds to the fade even when the time returns to its origin", () => {
  const p = player();
  p.pointer("down", 100, 0);
  p.pointer("move", 100, 100);
  p.at(500);
  assert.equal(p.guide(true)[0], .76 * .75);
  p.pointer("move", 100, 0);
  assert.equal(p.at(520), 0);
  assert.equal(p.guide(true)[0], .76 * .5);
  p.pointer("move", 100, -100);
  p.pointer("move", 100, 0);
  assert.deepEqual(p.guide(), []);
});

test("the entire dial guide fades together and stays hidden after a half turn", () => {
  const p = player();
  p.pointer("down", 90, 0);
  p.pointer("move", 100, 0);
  p.at(500);
  const initial = p.guide(true);
  assert.equal(initial.length, 4);
  p.pointer("move", 0, 100);
  assert.deepEqual(p.guide(true), initial.map(a => a / 2));
  p.pointer("move", -100, 0);
  assert.deepEqual(p.guide(), []);
  p.pointer("move", 0, 100);
  assert.deepEqual(p.guide(), []);
  p.pointer("up", 0, 100);
  p.pointer("down", 90, 0);
  p.pointer("move", 100, 0);
  p.at(1000);
  assert.deepEqual(p.guide(true), initial);
});

test("dial and swipe guides fade for half a second on drag and release", () => {
  for (const y of [0, 180]) {
    const p = player();
    p.pointer("down", 90, y);
    p.pointer("move", 100, y);
    assert.ok(p.guide(true).every(a => a === 0));
    p.at(250);
    const half = p.guide(true);
    p.at(500);
    const full = p.guide(true);
    assert.ok(full.length && Math.max(...full) > .8);
    assert.deepEqual(half, full.map(a => a / 2));
    p.pointer("up", 100, y);
    assert.deepEqual(p.guide(true), full);
    p.at(750);
    // The gold marker travels back on release, so fewer ruler ticks stay lit.
    if (y) {
      assert.equal(p.guide(true).at(-1), .5);
      assert.equal(p.guide(true).at(-2), .425);
    } else assert.deepEqual(p.guide(true), half);
    p.at(1000);
    assert.deepEqual(p.guide(), []);
  }
});

test("a tap or hold never shows a guide, even with slight finger movement", () => {
  for (const y of [0, 180]) {
    const p = player();
    p.pointer("down", 90, y);
    p.at(800);
    p.pointer("move", 92, y);
    assert.deepEqual(p.guide(), []);
    p.pointer("up", 92, y);
    assert.deepEqual(p.guide(), []);
  }
});

test("repeated lower drags resume the ruler fade and marker without a reset", () => {
  const p = player();
  const state = () => [p.guide(true).at(-2), p.guide("gold")[0][0][0]];
  p.pointer("down", 0, 180);
  p.pointer("move", 80, 180);
  p.at(500);
  p.pointer("up", 80, 180);
  p.at(700);
  const fading = state();
  p.pointer("down", 10, 180);
  assert.deepEqual(state(), fading);
  p.at(750);
  assert.deepEqual(state(), [.425, 40]);
  p.pointer("move", -30, 180);
  assert.deepEqual(state(), [.425, 40]);
  p.at(830);
  assert.ok(state()[0] > .425);
  assert.equal(state()[1], 0);
  const midway = state();
  p.pointer("up", -30, 180);
  p.pointer("down", 0, 180);
  p.pointer("move", 30, 180);
  assert.deepEqual(state(), midway);
  p.at(1330);
  assert.deepEqual(state(), [.85, 30]);
});

test("clock digits roll independently, reverse, blur with speed and settle on the latest reading", () => {
  let frame, now = 0;
  const reduced = {matches: false};
  function node() {
    return {
      children: [], dataset: {}, style: {setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; }},
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute() { delete this.dataset.next; }
    };
  }
  const ctx = vm.createContext({
    document: {createElement: node}, performance: {now: () => now},
    requestAnimationFrame(fn) { frame = fn; return 1; }
  });
  loadInputScripts(ctx);
  function advance(ms) {
    const run = frame;
    frame = null;
    run(now += ms);
  }
  const time = node(), update = ctx.rollingReadout(time, reduced);
  update("2358", 0);
  assert.ok(!frame);
  update("2359", 1, "23:59");
  advance(180);
  const strip = i => time.children[i].children[0];
  assert.equal(time["aria-label"], "23:59");
  assert.equal(strip(0).style.transform, undefined);
  assert.equal(strip(3).style.transform, "translateY(-50%)");
  assert.equal(strip(3).style["--smear"], undefined);
  advance(180);
  assert.equal(strip(3).textContent, "9");
  update("0000", 3000);
  advance(35);
  const medium = strip(0).style["--smear"];
  assert.match(medium, /em$/);
  advance(400);
  update("2359", -2592000);
  advance(35);
  assert.match(strip(0).style.transform, /^translateY\([1-9]/);
  const amount = parseFloat;
  assert.ok(amount(strip(0).style["--smear"]) > amount(medium));
  update("1624", -2592000);
  advance(40);
  advance(80);
  assert.equal(time.children.map((_, i) => strip(i).textContent).join(""), "1624");
  assert.equal(strip(0).style["--smear"], undefined);
  assert.ok(!frame);
  const sea = node(), reading = ctx.rollingReadout(sea, reduced);
  reading("9.9", 0);
  const ones = sea.children[0];
  reading("10.0", 9000);
  advance(24);
  assert.equal(sea.children[1], ones);
  assert.equal(sea.children[2], ".");
  assert.equal(ones.children[0].dataset.next, "0");
  reading("-0.3", -9000);
  advance(600);
  assert.equal(sea.children[0], "-");
  assert.equal(sea.children[3].children[0].textContent, "3");
  reading("", 0);
  assert.equal(sea.children.length, 0);
  reading("—", 0);
  assert.deepEqual(sea.children, ["—"]);
  const date = node(), setDate = ctx.rollingReadout(date, reduced);
  setDate("2026 12 31", 0);
  setDate("2027 01 01", 86400);
  advance(30);
  assert.equal(date.children[4], " ");
  assert.equal(date.children[3].children[0].dataset.next, "7");
  reduced.matches = true;
  advance(16);
  setDate("2026 12 31", -86400);
  assert.equal(date.children[3].children[0].textContent, "6");
  assert.ok(!frame);
});

test("dial hover follows pointer distance without a timer or a change to time", () => {
  const p = player();
  const marker = {angle: 1, distance: 90};
  const move = x => {
    p.pointer("move", x, 0, 1, "mouse");
    return p.guide(true, marker);
  };
  p.pointer("move", 95, 0);
  assert.deepEqual(p.guide(), []);
  const full = move(95);
  assert.ok(full.length >= 5 && full.every(a => a > 0 && a <= .32));
  const half = move(124.5);
  assert.ok(half.every((a, i) => Math.abs(a - full[i] / 2) < 1e-10));
  assert.equal(p.at(500), 0);
  assert.deepEqual(p.guide(true, marker), half);
  assert.deepEqual(move(150), []);
  assert.deepEqual(move(124.5), half);
  assert.ok(move(37.5).every((a, i) => Math.abs(a - half[i]) < 1e-10));
  assert.deepEqual(move(20), []);
  move(95);
  p.pointer("leave", 95, 0, 1, "mouse");
  assert.deepEqual(p.guide(), []);
});

test("landscape scrubbing starts at the digital time and stays in the left column", () => {
  for (const y of [132, 180, 260]) {
    const p = player(null, false, 600, 180);
    p.pointer("down", -460, y);
    p.pointer("move", -395, y);
    p.at(30);
    assert.ok(p.guide("gold").length > 0);
  }
  const p = player(null, false, 600, 180);
  p.pointer("down", 100, 0);
  p.pointer("move", 0, 100);
  assert.equal(p.at(50), day / 4);
});

test("Map locks each gesture to the side of the digital time boundary where it starts", () => {
  for (const landscape of [false, true]) {
    for (const above of [false, true]) {
      const p = mapPlayer();
      if (landscape) p.view.dial.rulerCenter = 70;
      const x = landscape ? -110 : 0;
      p.pointer("down", x, above ? 131 : 132);
      p.pointer("move", x + 40, above ? 170 : 90);
      p.at(32);
      assert.equal(!!p.view.globePreview, above);
      assert.equal(p.rate > 0, !above);
    }
  }
});

test("Map blur ramps in between six and twelve hours per second in both directions", () => {
  const {ctx} = mapPlayer();
  for (const sign of [-1, 1]) {
    const rate = sign * 21600;
    assert.equal(ctx.speedBlur(rate, true), 0);
    assert.equal(ctx.speedBlur(rate * 1.5, true), ctx.speedBlur(rate * 1.5) / 2);
    assert.equal(ctx.speedBlur(rate * 2, true), ctx.speedBlur(rate * 2));
    const jump = {from:0, target:rate * 500, duration:1000};
    assert.equal(Math.abs(ctx.jumpBlur(jump, .5, true)), 0);
    assert.ok(sign * ctx.jumpBlur(jump, .5) > 0);
  }
});

test("Map blur keeps slow scrubs sharp and fades during inertia", () => {
  const p = mapPlayer();
  p.view.animationPaused = true; // Adaptive quality can pause ambient motion.
  p.pointer("down", 0, 180);
  p.pointer("move", 30, 180);
  p.at(16);
  const slow = p.blur;
  assert.equal(slow, 0);
  p.pointer("move", 100, 180);
  assert.ok(p.at(32) < day);
  const fast = p.blur;
  assert.ok(fast > slow);
  p.pointer("move", -100, 180);
  p.at(48);
  assert.equal(p.blur, -fast);
  p.pointer("up", -100, 180);
  p.at(64);
  p.at(80);
  assert.ok(p.blur < 0 && p.blur > -fast);
  p.pointer("down", 0, 0);
  p.pointer("move", -80, 0);
  p.at(96);
  assert.equal(p.blur, 0);
  const reduced = mapPlayer(true);
  reduced.pointer("down", 0, 180);
  reduced.pointer("move", 100, 180);
  reduced.at(16);
  assert.notEqual(reduced.blur, 0);
});

test("return to now projects solar motion sideways at the equator and around the poles", () => {
  for (const sign of [-1, 1]) {
    const p = mapPlayer();
    p.view.timeData.offset = -sign * day;
    p.press("now");
    p.at(500);
    const motion = lat => p.ctx.mapBlurMotion(lat, 100, p.blur);
    assert.equal(Math.sign(motion(0).dx), -sign);
    assert.ok(Math.abs(motion(0).angle) < 1e-10);
    assert.ok(Math.abs(motion(-90).dx) < 1e-10);
    assert.equal(Math.sign(motion(-90).angle), -sign);
    assert.equal(motion(90).angle, -motion(-90).angle);
    assert.ok(Math.abs(motion(-45).dx) < Math.abs(motion(0).dx));
    assert.ok(Math.abs(motion(-45).angle) < Math.abs(motion(-90).angle));
    p.at(1000);
    assert.equal(p.blur, 0);
  }
});
