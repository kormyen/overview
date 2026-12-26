const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Astronomy = require("../js/lib/astronomy.browser.min.js");
const ctx = vm.createContext({ Astronomy, Date });
for (const file of ["data/time/timegregorian", "data/weather/scenes", "data/stars/catalog", "draw/stars"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"), ctx);
}
const stars = vm.runInContext("starDirections(HYG_STARS)", ctx);

test("catalogue contains normalised stars with a range of brightness", () => {
  assert.equal(stars.length, 8920);
  assert.ok(stars.every((s) => Math.abs(Math.hypot(s.x, s.y, s.z) - 1) < 1e-10));
  assert.ok(stars.some((s) => s.strength < 0.25));
  // The brightest stars retain their relative brightness without clipping.
  const sirius = stars[2445],
    canopus = stars[2274],
    polaris = stars[771];
  assert.ok(sirius.strength > 0.95 && sirius.strength > canopus.strength);
  assert.ok(canopus.strength > polaris.strength);
});

test("a star near the south pole is visible in Auckland and hidden in London", () => {
  const star = { x: 0, y: 0, z: -1 };
  const project = (lat, lon) =>
    ctx.projectStar(star, ctx.polarFrame(new Date("2026-06-20T12:03Z"), lat, lon), 1);
  assert.ok(project(-36.85, 174.76).up > 0);
  assert.equal(project(51.5, 0), null);
});

test("the session sky stays fixed at local midnight and responds to location changes", () => {
  const get = ctx.fixedSkyFrame(new Date("2026-12-20T03:23Z"));
  const nz = get(-36.85,174.76,"Pacific/Auckland");
  const expected = ctx.polarFrame(new Date("2026-12-20T11:00Z"),-36.85,174.76);
  assert.deepEqual(nz.rotation.rot,expected.rotation.rot);
  assert.equal(get(-36.85,174.76,"Pacific/Auckland"),nz);
  assert.notDeepEqual(get(-36.85,168,"Pacific/Auckland").rotation.rot,nz.rotation.rot);
  assert.equal(get(51.5,0,"Europe/London").sign,1);
  assert.deepEqual(get(-36.85,174.76,"Pacific/Auckland").rotation.rot,nz.rotation.rot);
});

test("Map stars follow longitude continuously through release, the date line and equator", () => {
  const get = ctx.fixedSkyFrame(new Date("2026-12-20T03:23Z"));
  const frame = get(-36, 175, "UTC", true);
  assert.equal(get(-36, 175, "Pacific/Auckland", true), frame);
  const position = (lat, lon) => ctx.projectStar(stars[2445], get(lat, lon, "UTC", true), 400, true);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(distance(position(-36, 175), position(-36, 176)) > 1);
  assert.ok(distance(position(-.001, 175), position(.001, 175)) < .1);
  assert.ok(distance(position(-36, 179.999), position(-36, -179.999)) < .1);
});

test("the night gradient fades at both edges, the centre and across the angle wrap", () => {
  const mask = (angle, r = 250) => ctx.nightMask(r * Math.cos(angle), r * Math.sin(angle), -1, 2);
  assert.equal(mask(-1.1), 0);
  assert.equal(mask(1.1), 0);
  assert.equal(mask(0, 0), 0);
  assert.ok(mask(0, 80) > 0 && mask(0, 80) < 1);
  assert.equal(mask(0), 1);
  assert.ok(mask(-0.99) < 0.001 && mask(0.99) < 0.001);
  assert.ok(Math.abs(mask(-0.75) - mask(0.75)) < 1e-8);
  assert.equal(ctx.nightMask(250, 0, 0, 2 * Math.PI), 1);
});

test("stars move in circles about the dial centre in both hemispheres", () => {
  const date = new Date("2026-06-20T12:03Z");
  for (const sign of [-1, 1]) {
    const lat = sign * 37;
    const star = { x: 0.5, y: 0, z: sign * Math.sqrt(0.75) };
    const positions = [0, 1, 3, 6].map((hour) => {
      const time = new Date(+date + hour * 3600000);
      const p = ctx.projectStar(star, ctx.polarFrame(time, lat, 174), 400);
      const local = Astronomy.Rotation_EQJ_HOR(time, new Astronomy.Observer(lat, 174, 0));
      const horizon = Astronomy.RotateVector(local, new Astronomy.Vector(star.x, star.y, star.z, time));
      assert.ok(Math.abs(horizon.z - p.up) < 1e-10);
      return p;
    });
    const first = positions[0];
    for (const p of positions) {
      assert.ok(Math.abs(Math.hypot(p.x, p.y) - Math.hypot(first.x, first.y)) < 0.001);
    }
    const last = positions.at(-1);
    const angle = Math.atan2(first.x * last.y - first.y * last.x, first.x * last.x + first.y * last.y);
    assert.ok(Math.abs((angle * 180) / Math.PI + sign * 90.246) < 0.01);
  }
});

// Zero-based catalogue rows for checking familiar groups in each hemisphere.
const patterns = {
  "Southern Cross": [
    [4650, 4681],
    [4573, 4770]
  ],
  Pointers: [[5174, 5365]],
  "Big Dipper": [
    [4221, 4211, 4467, 4576, 4221],
    [4576, 4809, 4958, 5090]
  ],
  Cassiopeia: [[57, 203, 291, 433, 578]],
  Orion: [
    [2064, 1810, 1866, 1911, 1954, 2064],
    [1866, 1723, 2007, 1954]
  ],
  Scorpius: [
    [5880, 5849, 5840],
    [5849, 5987, 6031, 6062, 6143, 6154, 6282, 6462, 6494, 6518, 6438, 6414]
  ],
  "Northern Cross": [
    [7737, 7606, 7241],
    [7340, 7606, 7761]
  ],
  "Great Square": [[49, 73, 8583, 8577, 49]],
  Teapot: [
    [6637, 6738, 6792, 6914, 6989, 7088, 7057, 6914],
    [6738, 6766, 7057]
  ],
  "Summer Triangle": [[6855, 7737, 7378, 6855]]
};

test("familiar star patterns are above the local horizon", () => {
  function visible(index, lat, lon, iso) {
    const frame = ctx.polarFrame(new Date(iso), lat, lon);
    const star = stars[index];
    const point = ctx.projectStar(star, frame, 400);
    return point !== null;
  }
  for (const name of ["Southern Cross", "Pointers"]) {
    for (const index of patterns[name].flat()) {
      assert.ok(visible(index, -36.85, 174.76, "2026-12-20T11:03Z"));
      assert.ok(!visible(index, 51.5, 0, "2026-12-20T00:03Z"));
    }
  }
  for (const index of [771, ...patterns["Big Dipper"].flat(), ...patterns.Cassiopeia.flat()]) {
    assert.ok(visible(index, 51.5, 0, "2026-03-20T00:03Z"));
  }
  for (const index of patterns.Orion.flat()) {
    assert.ok(visible(index, 0, 0, "2026-01-01T00:03Z"));
  }
  for (const index of Object.values(patterns).flat(2)) {
    assert.ok(stars[index].strength > 0.12);
  }
});

test("Auckland summer Cross is below centre and bright stars respect the night mask", () => {
  const frame = ctx.polarFrame(new Date("2026-12-20T11:03Z"), -36.85, 174.76);
  for (const i of patterns["Southern Cross"].flat()) {
    const p = ctx.projectStar(stars[i], frame, 400);
    assert.ok(p.y > 0);
    assert.ok(ctx.starOpacity(stars[i], p, 0, Math.PI, 1, 0, 165) > 0);
  }
  for (const y of [0, -100]) {
    assert.equal(ctx.starOpacity(stars[2445], { x: 0, y, up: 1 }, 0, Math.PI, 1, 0, 165), 0);
  }
});

test("the southern night field reaches the bottom edge without lighting the day side", () => {
  const frame = ctx.polarFrame(new Date("2026-12-20T11:03Z"), -36.85, 174.76);
  const radius = Math.hypot(500, 960) / (2 * Math.sqrt(1 + frame.cosLat));
  const opacity = (star, point) => ctx.starOpacity(star, point, 0.5, 2.2, 1, 0, 165);
  let bottom = 0;
  for (const star of stars) {
    const p = ctx.projectStar(star, frame, radius, true);
    if (!p || Math.abs(p.x) > 250 || Math.abs(p.y) > 480) continue;
    if (p.y < 0) assert.equal(opacity(star, p), 0);
    if (p.y > 430 && opacity(star, p) > 0.1) {
      assert.equal(ctx.projectStar(star, frame, radius), null);
      bottom++;
    }
  }
  assert.ok(bottom > 50);
});
