import assert from "node:assert/strict";

await import("../enginePhysics.js");
const EnginePhysics = globalThis.EnginePhysics;
const { createAssemblyFrame } = await import("../scene/frame.js");
const {
  validateSpec,
  exportSpec,
  importSpec,
  DEFAULT_SPEC,
  createSpecStore,
} = await import("../state/spec.js");
const { findCompatibleEntry, resolvePart } = await import("../scene/resolver.js");
const { createPhysicsConfig } = await import("../physics/adapter.js");

const common = {
  boreM: 0.086,
  strokeM: 0.086,
  conRodLengthM: 0.143,
  compressionRatio: 10,
  materialStrengthsPa: {
    conRodYieldPa: 1e15,
    wristPinYieldPa: 1e15,
    pistonYieldPa: 1e15,
    ringYieldPa: 1e15,
  },
};

function assertFiniteTree(value, path = "telemetry") {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `${path} contains a non-finite value`);
  } else if (Array.isArray(value)) {
    value.forEach((entry, index) => assertFiniteTree(entry, `${path}[${index}]`));
  } else if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      assertFiniteTree(entry, `${path}.${key}`);
    }
  }
}

for (const layout of ["I1", "I4", "I6", "V6", "V8", "V10", "V12", "F4", "F6", "R9", "W12", "WK2"]) {
  const count = layout === "WK2" ? 2 : Number(layout.match(/\d+$/)?.[0] || 1);
  const engine = new EnginePhysics({
    ...common,
    layout,
    cylinderCount: count,
    bankAngleRad: layout.startsWith("V") ? Math.PI / 3 : Math.PI / 2,
  });
  assert.equal(engine.cylinders.length, count);
  const cylinder = engine.cylinders[0];
  const crankRadius = common.strokeM / 2;
  const tdc = engine.kinematics(0, 0);
  const bdc = engine.kinematics(0, Math.PI);
  assert.ok(Math.abs(Math.abs(tdc.wristPinDistanceM - bdc.wristPinDistanceM) - common.strokeM) < 1e-12);
  assert.ok(tdc.wristPinDistanceM <= common.conRodLengthM + crankRadius + 1e-12);
  assert.ok(bdc.wristPinDistanceM >= common.conRodLengthM - crankRadius - 1e-12);
}

const frameSpec = validateSpec({
  ...DEFAULT_SPEC,
  layout: "V",
  cylinderCount: 8,
  bankAngleDeg: 90,
  boreMm: 92,
  strokeMm: 86,
  rodMm: 148,
});
const frame = createAssemblyFrame(frameSpec.spec);
assert.equal(frame.bankCount, 2);
assert.deepEqual(frame.cylindersPerBank, [4, 4]);
assert.ok(frame.deckHeight > frame.rod);
assert.ok(frame.pitch > frameSpec.spec.boreMm / 1000);
assert.equal(frame.banks.length, 2);
assert.equal(frame.banks.reduce((sum, bank) => sum + bank.cylinderCount, 0), 8);
for (const bank of frame.banks) {
  assert.equal(bank.cylinderCenters.length, 4);
  assert.equal(bank.intakePorts.length, 4);
  assert.equal(bank.exhaustPorts.length, 4);
  for (const point of [...bank.cylinderCenters.map((cylinder) => cylinder.world), ...bank.intakePorts, ...bank.exhaustPorts]) {
    assert.ok([point.x, point.y, point.z].every(Number.isFinite));
  }
}

const rodClampSpec = validateSpec({ ...DEFAULT_SPEC, strokeMm: 100, rodMm: 20 });
assert.equal(rodClampSpec.spec.rodMm, 120);
assert.ok(rodClampSpec.spec.rodMm >= rodClampSpec.spec.strokeMm * 1.2);

const store = createSpecStore({ ...DEFAULT_SPEC, cylinderCount: 4 });
store.set({ boreMm: 92, cylinderCount: 6 });
assert.equal(store.spec.boreMm, 92);
assert.equal(store.spec.cylinderCount, 6);
assert.deepEqual(
  importSpec(exportSpec(store.spec)),
  validateSpec(store.spec).spec,
);

let seed = 0x9e3779b9;
const random = () => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 0x100000000;
};
const layouts = ["I1", "I4", "I6", "V6", "V8", "V10", "V12", "F4", "F6", "R9", "W12"];
for (let index = 0; index < 1000; index++) {
  const layout = layouts[Math.floor(random() * layouts.length)];
  const count = Number(layout.match(/\d+$/)?.[0] || 1);
  const engine = new EnginePhysics({
    ...common,
    layout,
    cylinderCount: count,
    initialRpm: 700 + random() * 13000,
    ignitionAdvanceRad: random() * Math.PI / 3,
    volumetricEfficiency: 0.55 + random() * 0.55,
  });
  assertFiniteTree(engine.step(0.01, { throttle: random() }));
}

const weakRod = new EnginePhysics({
  ...common,
  layout: "V8",
  initialRpm: 20000,
  conRodAreaM2: 1e-8,
  materialStrengthsPa: {
    conRodYieldPa: 1,
    wristPinYieldPa: 7e8,
    pistonYieldPa: 3e8,
    ringYieldPa: 6e8,
  },
});
assert.ok(weakRod.step(1 / 1000).brokenParts.some((part) => part.part === "connectingRod"));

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
assert.ok(overRev.step(1 / 1000).brokenParts.some((part) =>
  ["wristPin", "connectingRod", "piston"].includes(part.part)));

const appSpec = validateSpec({ ...DEFAULT_SPEC, layout: "V", cylinderCount: 8, bankAngleDeg: 90 }).spec;
const adapterConfig = createPhysicsConfig(appSpec);
assert.equal(adapterConfig.cylinderCount, 8);
assert.equal(adapterConfig.layout, "V8");
assert.ok(adapterConfig.cylinders.every((cylinder) => Number.isFinite(cylinder.bankAngleRad)));

const fallback = await resolvePart("piston", appSpec, ["V", "piston"], () => ({
  type: "procedural",
  partType: "piston",
}));
assert.deepEqual(fallback, { type: "procedural", partType: "piston" });

const matchingManifest = {
  entries: [
    {
      partType: "piston",
      compatibility: ["V", "piston"],
      referenceDimensions: { boreMm: 92, strokeMm: 86 },
      file: "./assets/parts/piston.glb",
    },
  ],
};
assert.equal(
  findCompatibleEntry(matchingManifest, "piston", ["V", "piston"], appSpec)?.file,
  "./assets/parts/piston.glb",
);
assert.equal(
  findCompatibleEntry(matchingManifest, "piston", ["I", "piston"], appSpec),
  null,
);

console.log("Engine Forge self-test passed: kinematics, 1,000 finite sweeps, frame, clamping, failures, spec round-trip, and resolver fallback.");
