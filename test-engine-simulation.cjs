const assert = require("node:assert/strict");
const fs = require("node:fs");
const D = require("./engine-dynamics.js");

const html = fs.readFileSync("index.html", "utf8");
const modules = {};
const browser = { EngineForgeDynamics: D };

for (const name of ["catalog", "electric", "valvespring", "engine", "sim", "e3dcore"]) {
  const marker = `__M["${name}"] = (function () {`;
  const start = html.indexOf(marker);
  const end = html.indexOf("\n__M[", start + marker.length);
  assert.ok(start >= 0 && end > start, `Could not find ${name} module`);
  new Function("__M", "window", html.slice(start, end))(modules, browser);
}

const E = modules.engine;
const { BenchSim } = modules.sim;
const baseSpec = E.normalizeSpec(E.defaultSpec());
const cases = [
  { spec: baseSpec, cycleRad: 4 * Math.PI },
  { spec: E.normalizeSpec({ ...baseSpec, cycle: "6s" }), cycleRad: 6 * Math.PI },
  { spec: E.normalizeSpec({ ...baseSpec, layout: "WK" }), cycleRad: 6 * Math.PI },
];

for (const { spec, cycleRad } of cases) {
  const sim = new BenchSim(spec);
  assert.equal(sim.crankPeriod, cycleRad);
  sim.running = true;
  sim.rpm = 1200;
  sim.throttle = 1;
  sim.crank = cycleRad - 0.05;
  sim.step(1 / 60);
  assert.ok(sim.crank >= 0 && sim.crank < cycleRad);
  assert.ok(sim.pulseProfile);
  assert.ok(Number.isFinite(sim.rpm));
}

const changing = new BenchSim(baseSpec);
changing.running = true;
changing.rpm = 1200;
changing.throttle = 1;
changing.step(1 / 60);
assert.equal(changing.pulseProfile.cycleDeg, 720);
changing.setSpec(cases[1].spec);
assert.equal(changing.pulseProfile, null);
changing.step(1 / 60);
assert.equal(changing.pulseProfile.cycleDeg, 1080);

const { valveLift } = modules.e3dcore;
const lift = (degrees) => valveLift(degrees * Math.PI / 180, 360, 240, 10, 6);
assert.equal(lift(360), 10);
assert.equal(lift(360 + 720), 0);
assert.equal(lift(360 + 1080), 10);

const cold = new BenchSim(baseSpec);
cold.tCoolant = 249;
const originalRandom = Math.random;
let randomRolls = 0;
Math.random = () => { randomRolls++; return 0.5; };
try {
  cold.start();
  assert.equal(randomRolls, 0);
  cold.step(1.25);
  cold.step(0.1);
  assert.equal(cold.running, false);
  assert.equal(randomRolls, 0);
  assert.equal(cold.events.filter((event) => event.text === "Did not catch — try again.").length, 1);

  const warm = new BenchSim(baseSpec);
  warm.tCoolant = 279;
  warm.start();
  assert.equal(randomRolls, 0);
  warm.step(0.7);
  assert.equal(warm.running, true);
} finally {
  Math.random = originalRandom;
}

console.log("Engine simulation integration checks passed");
