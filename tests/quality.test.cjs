const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const RenderQuality = vm.runInNewContext(
  fs.readFileSync(require.resolve("../js/quality.js"), "utf8") + "\nRenderQuality"
);

test("manual quality skips startup probing and never reduces animation", () => {
  const quality = new RenderQuality("High");
  assert.equal(new StartupCheck().finished(0, quality), true);
  for (let now = 0; now < 30000; now += 80) {
    quality.record({clouds: 30}, 40);
    quality.sample(now, true, true);
    assert.equal(quality.skip(now, true), false);
  }
  assert.equal(quality.level, 0);
  assert.equal(quality.effects.clouds, 0);
  assert.equal(quality.paused, false);
  assert.equal(quality.costs.clouds, undefined);
});

test("Medium limits ambient animation to 30 FPS and renders input immediately", () => {
  const q = new RenderQuality("Medium");
  assert.equal(q.light, true);
  assert.equal(q.automatic, false);
  assert.equal(q.skip(0, true), false);
  assert.equal(q.skip(16, true), true);
  assert.equal(q.skip(33, true), false);
  assert.equal(q.skip(34, false), false);
  for (let t = 0; t < 10000; t += 100) q.sample(t);
  assert.equal(q.paused, false);
  assert.equal(q.light, true);
});

function session() {
  const quality = new RenderQuality();
  let time = 0;
  quality.sample(time);
  function run(count, dt) {
    let draws = 0;
    for (let i = 0; i < count; i++) {
      time += dt;
      quality.sample(time);
      if (!quality.skip(time, true)) draws++;
    }
    return draws;
  }
  return {quality, run};
}

test("startup, isolated stalls and idle refreshes do not lower quality", () => {
  const {quality, run} = session();
  run(40, 40);
  run(150, 16);
  for (let i = 0; i < 5; i++) {
    run(1, 400);
    run(90, 16);
  }
  run(10, 1000);
  run(60, 40);
  quality.reset();
  run(60, 40);
  assert.equal(quality.level, 0);
});

test("sustained load lowers one level at a time and recovery needs more time", () => {
  const {quality, run} = session();
  run(70, 40);
  assert.equal(quality.level, 0);
  run(10, 40);
  assert.equal(quality.level, 1);
  run(500, 19);
  assert.equal(quality.level, 1);
  run(300, 16);
  assert.equal(quality.level, 1);
  run(110, 16);
  assert.equal(quality.level, 0);
});

test("ambient limit allows interaction and detects recovery on skipped frames", () => {
  for (const hz of [60, 75, 120]) {
    const {quality, run} = session();
    run(400, 40);
    assert.equal(quality.level, 4);
    assert.ok(Math.abs(run(hz, 1000 / hz) - 30) <= 1);
    assert.equal(quality.skip(17001, false), false);
    run(hz * 7, 1000 / hz);
    assert.equal(quality.level, 3);
    run(hz * 24, 1000 / hz);
    assert.equal(quality.level, 0);
  }
});

test("a failed full animation retry ends after three consecutive slow ambient frames", () => {
  const {quality, run} = session();
  run(400, 40);
  assert.equal(quality.light, true);
  for (let i = 0; i < 500 && quality.light; i++) run(1, 16);
  assert.equal(quality.level, 3);
  run(2, 100);
  run(1, 16);
  run(2, 100);
  assert.equal(quality.light, false);
  run(1, 100);
  assert.equal(quality.light, true);
  assert.equal(quality.recovery, 24);
  assert.equal(quality.paused, false);
});

test("stable 30 Hz callbacks preserve quality unless the draws are expensive", () => {
  const {quality, run} = session();
  quality.record({clouds: 1, weather: 2, stars: 0, wind: 0}, 5);
  run(210, 1000 / 30);
  assert.equal(quality.level, 0);
  quality.record({clouds: 1, weather: 23, stars: 0, wind: 0}, 29);
  run(80, 1000 / 30);
  assert.equal(quality.effects.weather, 1);
  assert.equal(quality.effects.clouds, 0);
});

test("recurring uneven frames trigger adaptation even when the average exceeds 50 FPS", () => {
  const {quality, run} = session();
  quality.record({clouds: 1, weather: 0, stars: 7, wind: 0}, 10);
  for (let i = 0; i < 50; i++) {
    run(4, 12);
    run(1, 36);
  }
  assert.equal(quality.effects.stars, 1);
  assert.equal(quality.effects.weather, 0);
});

test("failed recovery increases the next wait and leaves other effects alone", () => {
  const {quality, run} = session();
  quality.record({clouds: 9, weather: 2, stars: 0, wind: 1}, 16);
  run(85, 40);
  run(480, 16);
  assert.equal(quality.level, 0);
  run(85, 40);
  assert.equal(quality.recovery, 24);
  run(480, 16);
  assert.equal(quality.effects.clouds, 1);
  run(420, 16);
  assert.equal(quality.level, 0);
});

test("Settings limits only ambient draws and permits immediate input", () => {
  const quality = new RenderQuality();
  let frames = 0;
  for (let i = 0; i < 60; i++) if (!quality.skip(i * 1000 / 60, true, true)) frames++;
  assert.equal(frames, 10);
  assert.equal(quality.skip(985, false, true), false);
  assert.equal(quality.skip(990, true, false), false);
});

test("snow pressure reduces only snow and recovery reverses the change", () => {
  const {quality, run} = session();
  quality.record({rain: 3, snow: 12, clouds: 2, weather: 1}, 21);
  run(85, 40);
  assert.deepEqual({...quality.effects}, {clouds: 0, weather: 0, rain: 0, snow: 1, stars: 0, wind: 0});
  run(480, 16);
  assert.equal(quality.effects.snow, 0);
});

test("static fallback requires sustained ambient performance below 20 FPS", () => {
  const {quality, run} = session();
  run(100, 50);
  assert.equal(quality.paused, false);
  run(15, 65);
  run(80, 16);
  assert.equal(quality.paused, false);
  run(40, 65);
  assert.equal(quality.light, true);
  assert.equal(quality.paused, false);
  run(60, 65);
  assert.equal(quality.paused, true);
  assert.equal(quality.skip(quality.retryAt - 1, false), false);
});

test("slow interaction and deliberate one-second idle ticks do not pause motion", () => {
  const quality = new RenderQuality();
  for (let t = 0; t < 8000; t += 75) quality.sample(t, false);
  for (let t = 9000; t < 19000; t += 1000) quality.sample(t);
  assert.equal(quality.paused, false);
});

test("idle draws preserve the pause, failed retries back off and sustained recovery clears the delay", () => {
  const quality = new RenderQuality();
  let now = 0;
  for (const delay of [15000, 30000, 60000, 120000, 120000]) {
    for (let i = 0; i < 120 && !quality.paused; i++) quality.sample(now += 65);
    assert.ok(quality.paused);
    assert.equal(quality.retryAt - now, delay);
    quality.reset();
    quality.sample(now + delay - 1);
    assert.ok(quality.paused);
    now += delay;
    quality.sample(now, false);
    assert.ok(quality.paused);
    quality.sample(++now);
    assert.equal(quality.paused, false);
  }
  for (let i = 0; i < 750; i++) quality.sample(now += 16);
  assert.equal(quality.retryDelay, 15000);
  assert.equal(quality.paused, false);
});

test("unfocused draws cannot change quality or complete a partial slowdown", () => {
  const q = new RenderQuality();
  for (let t = 0; t < 2900; t += 65) q.sample(t);
  assert.ok(q.severe > 0);
  q.setFocused(false, 2900);
  for (let t = 2900; t < 20000; t += 65) {
    q.record({snow: 55}, 65);
    q.sample(t);
  }
  assert.equal(q.level, 0);
  assert.equal(q.paused, false);
  assert.equal(q.costs.snow, undefined);
  q.setFocused(true, 20000);
  for (let t = 20000; t < 21800; t += 65) q.sample(t);
  assert.equal(q.paused, false);
  assert.equal(q.level, 0);
});

test("returning focus retries static mode immediately with a fresh warm-up", () => {
  const q = new RenderQuality();
  q.record({snow: 10}, 11);
  q.useLight(0);
  for (let t = 0; t < 4000; t += 65) q.sample(t);
  assert.ok(q.paused);
  q.setFocused(true, 4000);
  assert.ok(q.paused);
  q.setFocused(false, 4200);
  q.sample(q.retryAt + 1);
  assert.ok(q.paused);
  q.setFocused(true, 25000);
  assert.equal(q.paused, false);
  assert.equal(q.effects.snow, 1);
  q.sample(25000, false);
  assert.equal(q.ready, 26000);
  for (let t = 25065; t < 29000; t += 65) q.sample(t);
  assert.ok(q.paused);
  q.setFocused(false, 29000);
  q.setFocused(true, 29100);
  assert.equal(q.paused, false);
});

const StartupCheck = vm.runInNewContext(
  fs.readFileSync(require.resolve("../js/quality.js"), "utf8") + "\nStartupCheck"
);

function startClock(intervals, work = 5) {
  const check = new StartupCheck();
  const quality = new RenderQuality();
  let now = 0;
  assert.equal(check.finished(now, quality), false);
  quality.record({clouds: work}, work);
  for (const dt of [600, ...intervals]) {
    now += dt;
    if (check.finished(now, quality)) return quality;
  }
  assert.fail("startup did not finish");
}

test("startup ignores texture setup, isolated stalls and a cheap 30 Hz cap", () => {
  for (const dt of [16, 33]) {
    const q = startClock([dt, 80, dt, dt, dt, 75, dt, dt]);
    assert.equal(q.level, 0);
    assert.equal(q.paused, false);
  }
});

test("startup tries lighter animation before disabling motion below 20 FPS", () => {
  const q = startClock([...Array(8).fill(33), ...Array(8).fill(40)], 25);
  assert.equal(q.light, true);
  assert.equal(q.effects.clouds, 2);
  assert.equal(q.paused, false);
  const recovered = startClock([65, 58, 120, ...Array(8).fill(50)]);
  assert.equal(recovered.light, true);
  assert.equal(recovered.paused, false);
  const slow = startClock([65, 58, 120, ...Array(8).fill(55)]);
  assert.equal(slow.paused, true);
  slow.sample(slow.retryAt);
  assert.equal(slow.light, true);
  assert.equal(slow.paused, false);
});

test("continuous long frames count only during focused animation", () => {
  const q = new RenderQuality();
  q.setFocused(false, 0);
  for (let i = 0; i < 10; i++) q.sample(i * 700, true, true);
  assert.equal(q.paused, false);
  q.setFocused(true, 7000);
  for (let i = 10; i < 26; i++) q.sample(i * 700, true, true);
  assert.equal(q.paused, true);
});

test("light animation continues at 20 FPS and stops below it even with extra callbacks", () => {
  const {quality, run} = session();
  quality.useLight(0);
  run(160, 50);
  assert.equal(quality.paused, false);
  assert.equal(quality.light, true);
  // 31 callbacks per second, but the short callback comes too early to draw.
  for (let i = 0; i < 70; i++) {
    run(1, 55);
    run(1, 10);
  }
  assert.equal(quality.paused, true);
});

test("light animation ignores unfocused and interactive slow frames", () => {
  const q = new RenderQuality();
  q.useLight(0);
  q.setFocused(false, 0);
  for (let t = 0; t < 9000; t += 80) q.sample(t);
  q.setFocused(true, 9000);
  for (let t = 9000; t < 18000; t += 80) q.sample(t, false);
  assert.equal(q.paused, false);
  assert.equal(q.light, true);
});
