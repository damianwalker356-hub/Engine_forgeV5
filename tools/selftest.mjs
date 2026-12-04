import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const EnginePhysics = require("../enginePhysics.js");
const Runtime = require("../enginePhysicsRuntime.js");
const EngineSpec = require("../engineSpec.js");
const Dynamics = require("../engine-dynamics.js");

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const modules = {};
const browser = { EngineForgeDynamics: Dynamics };
for (const name of ["catalog", "electric", "valvespring", "engine"]) {
  const marker = `__M["${name}"] = (function () {`;
  const start = html.indexOf(marker);
  const end = html.indexOf("\n__M[", start + marker.length);
  assert.ok(start >= 0 && end > start, `Could not find embedded ${name} module`);
  new Function("__M", "window", html.slice(start, end))(modules, browser);
}

const material = [
  { id: "rod", yield: 800 },
  { id: "pin", yield: 700 },
  { id: "piston", yield: 300 },
];
const aspirations = [
  { id: "na", kind: "na" },
  { id: "turbo", kind: "turbo" },
];
const C = {
  MATERIALS: material,
  ASPIRATION: aspirations,
  byId(list, id) { return list.find((entry) => entry.id === id) || list[0]; },
  fuelOf: () => ({ stoich: 14.7, lhv: 44, on: 95 }),
};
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
const baseSpec = {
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
};
const safeStrengths = {
  conRodYieldPa: 1e15,
  wristPinYieldPa: 1e15,
  pistonYieldPa: 1e15,
  ringYieldPa: 1e15,
};
const common = {
  boreM: 0.086,
  strokeM: 0.086,
  conRodLengthM: 0.143,
  compressionRatio: 10,
  materialStrengthsPa: safeStrengths,
};

function assertFiniteTree(value, path = "telemetry") {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `${path} contains a non-finite value`);
  } else if (Array.isArray(value)) {
    value.forEach((entry, index) => assertFiniteTree(entry, `${path}[${index}]`));
  } else if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) assertFiniteTree(entry, `${path}.${key}`);
  }
}

for (const layout of ["I1", "I4", "V8", "V12", "F6"]) {
  const engine = new EnginePhysics({ ...common, layout, bankAngleRad: Math.PI / 3 });
  const count = Number(layout.match(/\d+$/)[0]);
  assert.equal(engine.cylinders.length, count);
  const cylinder = engine.cylinders[0];
  const tdcAngle = cylinder.crankPhaseRad + cylinder.bankOffset;
  const bdcAngle = tdcAngle + Math.PI;
  const tdc = engine.kinematics(0, tdcAngle);
  const bdc = engine.kinematics(0, bdcAngle);
  assert.ok(Math.abs((tdc.wristPinDistanceM - bdc.wristPinDistanceM) - common.strokeM) < 1e-12);

  const firingAngles = engine.cylinders
    .map((entry) => ((entry.crankPhaseRad + entry.bankOffset) * 180 / Math.PI % 720 + 720) % 720)
    .sort((a, b) => a - b);
  const intervals = firingAngles.map((angle, index) =>
    index + 1 < count ? firingAngles[index + 1] - angle : 720 - angle + firingAngles[0]);
  assert.ok(Math.abs(intervals.reduce((sum, angle) => sum + angle, 0) - 720) < 1e-9);
}

const clamped = Runtime.createEnginePhysicsConfig(
  { ...baseSpec, stroke: 100, rod: 20 },
  E,
  C,
);
assert.equal(clamped.conRodLengthM, 0.12);

let seed = 0x5eed1234;
const random = () => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 0x100000000;
};
const layouts = ["I1", "I4", "V8", "V12", "F6"];
for (let index = 0; index < 24; index++) {
  const layout = layouts[Math.floor(random() * layouts.length)];
  const engine = new EnginePhysics({
    ...common,
    layout,
    initialRpm: 700 + random() * 6500,
    ignitionAdvanceRad: random() * Math.PI / 3,
    volumetricEfficiency: 0.55 + random() * 0.55,
  });
  assertFiniteTree(engine.step(0.01, { throttle: random() }));
}

const weakRod = new EnginePhysics({
  ...common,
  layout: "I4",
  initialRpm: 20000,
  conRodAreaM2: 1e-8,
  materialStrengthsPa: { ...safeStrengths, conRodYieldPa: 1 },
});
const failure = weakRod.step(1 / 1000);
assert.ok(failure.brokenParts.some((part) => part.part === "connectingRod"));

const overRev = new EnginePhysics({
  ...common,
  layout: "V8",
  initialRpm: 20000,
  materialStrengthsPa: {
    conRodYieldPa: 8e8,
    wristPinYieldPa: 7e8,
    pistonYieldPa: 3e8,
    ringYieldPa: 6e8,
  },
});
assert.ok(overRev.step(1 / 1000).brokenParts.some((part) => part.part === "wristPin"));

const frameEngine = new EnginePhysics({
  ...common,
  layout: "V8",
  initialRpm: 800,
  bankAngleRad: Math.PI / 3,
});
frameEngine.step(1 / 60, { throttle: 0.5 });
assert.ok(frameEngine.maxObservedSubstepAngleRad <= Math.PI / 180 + 1e-12);
assert.ok(frameEngine.lastSubstepCount < 100, "ring dynamics must not oversubstep a rendered frame");

const spec = EngineSpec.validateSpec({ ...baseSpec, schemaVersion: 1 });
assert.deepEqual(EngineSpec.importSpec(EngineSpec.exportSpec(spec)), spec);
assert.equal(EngineSpec.validateSpec({ stroke: 100, rod: 20 }).rod, 120);
const defaultSpec = modules.engine.normalizeSpec(modules.engine.defaultSpec());
assert.deepEqual(
  EngineSpec.importSpec(EngineSpec.exportSpec(defaultSpec)),
  EngineSpec.validateSpec(defaultSpec),
);
assert.throws(
  () => EngineSpec.importSpec({ app: "Engine Forge", version: 4, spec: { bore: Infinity } }),
  /finite number/,
);

console.log("Engine Forge self-test passed: kinematics, phasing, finite telemetry, rod clamp, material/over-rev failure, frame stepping, and spec round-trip.");
