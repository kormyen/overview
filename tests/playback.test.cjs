const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const day = 86400000;

function player() {
  let t = 0;
  const elements = new Map();
  function getElementById(id) {
    if (!elements.has(id))
      elements.set(id, {
        classList: { add() {}, remove() {} },
        setAttribute() {},
        addEventListener(name, fn) {
          this["on" + name] = fn;
        }
      });
    return elements.get(id);
  }
  const ctx = vm.createContext({
    DAY_MS: day,
    performance: { now: () => t },
    matchMedia: () => ({ matches: false }),
    settings: { container: getElementById("settings"), sample: { value: "" } },
    window: getElementById("window"),
    document: { getElementById, addEventListener() {} },
    setTimeout() {},
    clearTimeout() {}
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8"), ctx);
  const timeData = { offset: 0 };
  const input = new ctx.Input({ canvas: getElementById("overview"), timeData, refresh() {} });
  return {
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

test("play advances one day per 12 seconds and pause holds the offset", () => {
  const p = player();
  p.press("playTime");
  const offset = p.at(12000);
  assert.equal(offset + 12000, day);
  p.press("playTime");
  assert.equal(p.at(16000), offset);
  p.press("playTime");
  assert.equal(p.at(22000), offset + day / 2 - 6000);
});

test("timeline durations have a half-second floor and scale after a year", () => {
  const ctx = vm.createContext({DAY_MS: day});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8"), ctx);
  for (const [days, ms] of [[0.1,500], [7,1000], [365,1000], [730.5,2000], [1095.75,3000]])
    assert.equal(ctx.eventDuration(days * day), ms);
});

test("timeline slows down for eclipse ingress and lands at the selected instant", () => {
  const ctx = vm.createContext({DAY_MS: day});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/input.js"), "utf8"), ctx);
  const jump = {from: 0, target: 730 * day, approach: 730 * day - 3600000};
  assert.equal(ctx.jumpOffset(jump, 0), 0);
  assert.equal(ctx.jumpOffset(jump, .4), jump.approach);
  assert.equal(ctx.jumpOffset(jump, .7), jump.target - 1800000);
  assert.equal(ctx.jumpOffset(jump, 1), jump.target);
});
