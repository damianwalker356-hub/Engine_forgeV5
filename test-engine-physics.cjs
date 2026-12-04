const assert = require("node:assert/strict");
const EnginePhysics = require("./enginePhysics.js");

const { constants } = EnginePhysics;
const SI = {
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

for (const layout of ["I1", "I3", "I4", "I5", "I6", "I8", "I12", "V6", "V8", "V10", "V12", "F4", "F6"]) {
  const engine = new EnginePhysics({ ...SI, layout });
  assert.equal(engine.getTelemetry().cylinders.length, Number(layout.match(/\d+$/)[0]));
}

const inline = new EnginePhysics({ ...SI, layout: "I4" });
const crankRadius = SI.strokeM / 2;
const rodLength = SI.conRodLengthM;
const tdc = inline.kinematics(0, 0);
const bdc = inline.kinematics(0, Math.PI);
assert.ok(Math.abs(tdc.wristPinDistanceM - (rodLength + crankRadius)) < 1e-12);
assert.ok(Math.abs(bdc.wristPinDistanceM - (rodLength - crankRadius)) < 1e-12);
assert.ok(Math.abs(tdc.volumeM3 - Math.PI * SI.boreM ** 2 / 4 * SI.strokeM / 9) < 1e-12);

const vEngine = new EnginePhysics({ ...SI, layout: "V8", bankAngleRad: Math.PI / 2 });
const vTelemetry = vEngine.getTelemetry();
assert.ok(Math.abs(vTelemetry.cylinders[0].bankAngleRad + Math.PI / 4) < 1e-12);
assert.ok(Math.abs(vTelemetry.cylinders[1].bankAngleRad - Math.PI / 4) < 1e-12);
for (const cylinder of vTelemetry.cylinders) {
  assert.ok(Math.abs(cylinder.pistonPositionM.x + Math.sin(cylinder.bankAngleRad) * cylinder.pistonOffsetFromCrankM) < 1e-12);
  assert.ok(Math.abs(cylinder.pistonPositionM.y - Math.cos(cylinder.bankAngleRad) * cylinder.pistonOffsetFromCrankM) < 1e-12);
  assert.ok(Math.abs(cylinder.conRodRotationRad - cylinder.bankAngleRad - cylinder.conRodAngleRad) < 1e-12);
}
assert.equal(vTelemetry.crankshaftAxis, "z");
assert.equal(vTelemetry.crankshaftRotationRad, -vTelemetry.crankAngleRad);
assert.ok(vEngine.bankAngles instanceof Float64Array);

const flat = new EnginePhysics({ ...SI, layout: "F4" }).getTelemetry();
assert.ok(Math.abs(flat.cylinders[0].bankAngleRad + Math.PI / 2) < 1e-12);
assert.ok(Math.abs(flat.cylinders[1].bankAngleRad - Math.PI / 2) < 1e-12);
const customBanks = new EnginePhysics({ ...SI, layout: "V6", bankAngles: new Float64Array([-0.5, 0.5, -0.5, 0.5, -0.5, 0.5]) }).getTelemetry();
assert.deepEqual(customBanks.bankAngles, [-0.5, 0.5, -0.5, 0.5, -0.5, 0.5]);

const valve = { openAngleRad: 7 * Math.PI / 4, closeAngleRad: Math.PI / 4, maxLiftM: 0.01, valveDiameterM: 0.03, valveCount: 2, dischargeCoefficient: 0.7 };
assert.ok(EnginePhysics.valveLiftAt(7 * Math.PI / 4, valve, 2 * Math.PI) < 1e-12);
assert.ok(Math.abs(EnginePhysics.valveLiftAt(0, valve, 2 * Math.PI) - 0.01) < 1e-12);
assert.ok(EnginePhysics.valveLiftAt(Math.PI / 4, valve, 2 * Math.PI) < 1e-12);
const chokedFlow = EnginePhysics.compressibleMassFlow(300000, 300, 50000, 1e-4, 0.7, 287.05, 1.4);
const subsonicFlow = EnginePhysics.compressibleMassFlow(300000, 300, 250000, 1e-4, 0.7, 287.05, 1.4);
assert.ok(chokedFlow > subsonicFlow && subsonicFlow > 0);
assert.ok(EnginePhysics.signedOrificeFlow(300000, 300, 250000, 310, 1e-4, 0.7, 287.05, 1.4) > 0);
assert.ok(EnginePhysics.signedOrificeFlow(250000, 310, 300000, 300, 1e-4, 0.7, 287.05, 1.4) < 0);
assert.ok(Number.isFinite(EnginePhysics.wiebeFraction(0.5, 1, 5, 2)));
assert.equal(EnginePhysics.wiebeFraction(0, 1, 5, 2), 0);

const fast = new EnginePhysics({ ...SI, layout: "I4", initialRpm: 20000 });
const fastState = fast.step(1 / 60, { throttle: 1 });
assert.ok(fastState.substepCount > 1000);
assert.ok(fastState.maxSubstepAngleRad <= constants.maxCrankAngleStepRad * (1 + 1e-10));
assert.ok(Number.isFinite(fastState.rpm));
assert.ok(fastState.cylinders.every((c) => c.cylinderPressurePa > 0 && c.cylinderTempK >= 150));

const fired = new EnginePhysics({ ...SI, layout: "I4", initialRpm: 900, ignitionAdvanceRad: 0.1 });
fired.step(0.3, { throttle: 1 });
assert.ok(fired.cylinders.some((c) => c.burnedFuelKg > 0));
assert.ok(fired.getTelemetry().manifoldPressurePa > 0);
assert.ok(fired.getTelemetry().cylinders.every((c) => c.exhaustPulseMassFlow >= 0));

const weak = new EnginePhysics({
  ...SI,
  layout: "I3",
  initialRpm: 12000,
  conRodAreaM2: 1e-8,
  materialStrengthsPa: { ...SI.materialStrengthsPa, conRodYieldPa: 1 },
});
const failed = weak.step(1 / 1000);
assert.ok(failed.brokenParts.some((part) => part.part === "connectingRod"));
assert.ok(failed.cylinders.some((c) => c.failed && c.combustionIntensity === 0));

const forced = new EnginePhysics({
  ...SI,
  layout: "I4",
  initialRpm: 2400,
  supercharger: { pressureRatio: 1.35, bypassOpen: false },
});
const forcedState = forced.step(0.1, { throttle: 1 });
assert.ok(forcedState.manifoldPressurePa > forced.ambientPressurePa);
assert.ok(forcedState.boostPsi > 0);
const reset = forced.reset();
assert.equal(reset.timeS, 0);
assert.equal(reset.brokenParts.length, 0);

const turbo = new EnginePhysics({
  ...SI,
  layout: "I4",
  initialRpm: 2400,
  turbo: { wastegatePressurePa: 110000 },
});
const turboState = turbo.step(0.3, { throttle: 1 });
assert.ok(turboState.turbo.shaftSpeedRadPerS > 0);
let wastegateOpened = turboState.turbo.wastegateOpen;
for (let frame = 0; frame < 60; frame++) {
  const state = turbo.step(1 / 60, { throttle: 1 });
  wastegateOpened ||= state.turbo.wastegateOpen;
}
assert.equal(wastegateOpened, true);

assert.throws(() => new EnginePhysics({ layout: "V8", compressionRatio: 1 }), RangeError);
assert.throws(() => new EnginePhysics({ layout: "I17" }), RangeError);
assert.throws(() => inline.step(0), RangeError);

console.log("Engine physics module checks passed");
