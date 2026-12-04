const assert = require("node:assert/strict");
const D = require("./engine-dynamics.js");

assert.equal(D.cycleDegrees(2), 360);
assert.equal(D.cycleDegrees(4), 720);
assert.equal(D.cycleDegrees(6), 1080);
assert.throws(() => D.cycleDegrees(0), RangeError);

const even = D.createFiringModel([180, 180, 180, 180], 720);
assert.deepEqual(even.events, [0, 180, 360, 540]);
const uneven = D.createFiringModel([90, 150, 90, 150, 90, 150], 720);
assert.deepEqual(uneven.events, [0, 90, 240, 330, 480, 570]);
assert.throws(() => D.createFiringModel([180, 180], 720), RangeError);
assert.throws(() => D.createFiringModel([0, 720], 720), RangeError);

function average(profile, cycleDeg, count = 20000, strength = 0.4) {
  const cycleRad = cycleDeg * Math.PI / 180;
  let total = 0;
  for (let i = 0; i < count; i++) {
    total += D.averageTorqueMultiplier(cycleRad * i / count, 0, profile, strength);
  }
  return total / count;
}

for (const model of [even, uneven, D.createFiringModel([1080], 1080)]) {
  const profile = D.createPulseProfile(model, 32);
  assert.ok(Math.abs(average(profile, model.cycleDeg) - 1) < 1e-4);
  const cycleRad = model.cycleDeg * Math.PI / 180;
  for (const angle of [0, 0.31, 2.7, 8.2]) {
    const atAngle = D.averageTorqueMultiplier(angle, 0, profile, 0.4);
    const nextCycle = D.averageTorqueMultiplier(angle + cycleRad, 0, profile, 0.4);
    assert.ok(Math.abs(atAngle - nextCycle) < 1e-10);
  }
  assert.ok(Math.abs(D.averageTorqueMultiplier(0, cycleRad, profile, 0.4) - 1) < 1e-12);
}

const single = D.createPulseProfile(D.createFiringModel([720], 720), 30);
assert.ok(D.averageTorqueMultiplier(0, 0, single, 0.6) > D.averageTorqueMultiplier(Math.PI / 2, 0, single, 0.6));
assert.ok(D.averageTorqueMultiplier(0, 0, single, 0.6) >= 0);
assert.equal(D.averageTorqueMultiplier(0, 0, single, 0), 1);
assert.equal(D.averageTorqueMultiplier(0, 0, D.createPulseProfile(D.createFiringModel([], 720), 30), 0.6), 1);
assert.ok(D.rippleStrength(1) > D.rippleStrength(8));

console.log("Engine firing dynamics checks passed");
