const assert = require("node:assert/strict");
const EnginePhysics = require("./enginePhysics.js");
const Runtime = require("./enginePhysicsRuntime.js");

const E = {
  geometry(spec) {
    return {
      n: spec.cyl,
      layout: { radial: false },
      strokes: 4,
      rotary: false,
      ev: false,
      opposed: false,
    };
  },
  firingOrder(_spec, geometry) {
    return Array.from({ length: geometry.n }, (_, index) => index + 1);
  },
  idleRpm: () => 800,
};
const materials = [
  { id: "rod", yield: 800 },
  { id: "pin", yield: 700 },
  { id: "piston", yield: 300 },
];
const aspirations = [
  { id: "na", kind: "na" },
  { id: "turbo", kind: "turbo" },
  { id: "roots", kind: "pd" },
];
const C = {
  MATERIALS: materials,
  ASPIRATION: aspirations,
  byId(list, id) { return list.find((entry) => entry.id === id) || list[0]; },
  fuelOf: () => ({ stoich: 14.7, lhv: 44, on: 95 }),
};
function spec(overrides = {}) {
  return {
    layout: "I",
    cyl: 4,
    bore: 86,
    stroke: 86,
    rod: 140,
    cr: 10,
    bankAngle: 0,
    valves: 4,
    ivd: 34,
    evd: 29,
    camDur: 220,
    camLift: 9,
    lsa: 110,
    lambda: 0.9,
    timingTrim: 0,
    aspiration: "na",
    boost: 0,
    rodMat: "rod",
    pinMat: "pin",
    pistonMat: "piston",
    ...overrides,
  };
}
class LegacyBenchSim {
  constructor(value) { this.spec = value; this.legacy = true; }
  setSpec(value) { this.spec = value; }
}
const deps = { EnginePhysics, E, C, LegacyBenchSim };

const clamped = Runtime.createEnginePhysicsConfig(spec({ stroke: 100, rod: 50 }), E, C);
assert.ok(clamped.conRodLengthM > clamped.strokeM / 2);
assert.equal(clamped.boreM, 0.086);
assert.deepEqual(clamped.firingOrder, [0, 1, 2, 3]);
assert.equal(clamped.intakeValve.valveCount, 2);
assert.equal(clamped.intakeValve.valveDiameterM, 0.034);

for (const [layout, count, bankAngle] of [["I", 1, 0], ["I", 4, 0], ["V", 8, 90], ["V", 12, 60], ["V", 12, 90]]) {
  const config = Runtime.createEnginePhysicsConfig(spec({ layout, cyl: count, bankAngle }), E, C);
  const engine = new EnginePhysics(config);
  assert.equal(engine.getTelemetry().cylinders.length, count);
  if (layout === "V") assert.equal(engine.layout.type, "V");
}

const idle = Runtime.createBenchSim(spec(), deps);
idle.start();
for (let frame = 0; frame < 70; frame++) idle.step(1 / 60);
assert.equal(idle.running, true);
assert.ok(idle.rpm > 0);

const engine = Runtime.createBenchSim(spec(), deps);
assert.equal(engine.physics.layout.count, 4);
engine.start();
engine.throttle = 0.5;
for (let frame = 0; frame < 120; frame++) engine.step(1 / 60);
assert.ok(engine.rpm > 0);
assert.ok(engine.physics.timeS > 0.4);
assert.ok(engine.getRenderTelemetry().cylinders.every((cylinder) => Number.isFinite(cylinder.pistonDistanceFromCrankM)));

const rpmBeforeRebuild = engine.rpm;
engine.setSpec(spec({ bore: 92 }));
assert.equal(engine.physics.cylinders[0].boreM, 0.092);
assert.ok(engine.rpm >= rpmBeforeRebuild * 0.9);
engine.throttle = 1;
for (let frame = 0; frame < 20; frame++) engine.step(1 / 60);
assert.ok(engine.rpm > 0);

engine.setLiveParameters({ boostPsi: 25, ignitionAdvanceDeg: 31, throttle: 1 });
assert.equal(engine.physics.turbo, null);
assert.equal(engine.physics.ignitionAdvanceRad, 31 * Math.PI / 180);

engine.setSpec(spec({ layout: "V", cyl: 8, bankAngle: 90, aspiration: "turbo", boost: 30 }));
engine.setLiveParameters({ boostPsi: 80, ignitionAdvanceDeg: 35 });
assert.ok(engine.physics.turbo.wastegatePressurePa > 600000);
engine.physics.materialStrengthsPa.pistonYieldPa = 1;
engine.load = 1;
engine.throttle = 1;
engine.start();
for (let frame = 0; frame < 10 && !engine.failed; frame++) engine.step(1 / 60);
assert.ok(engine.failed);
assert.ok(engine.physics.getTelemetry().brokenParts.length > 0);

const fallback = Runtime.createBenchSim(spec({ layout: "WK" }), deps);
assert.equal(fallback.legacy, true);

console.log("Engine physics runtime integration checks passed");
