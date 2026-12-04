import { CATALOG, getFuel, getMaterial } from "../catalog.js";

const DEG = Math.PI / 180;
const ATM = 101325;

function layoutPrefix(layoutId) {
  return layoutId === "B" ? "B" : layoutId === "F" ? "F" : layoutId === "WK" ? "WK" : layoutId === "EV" ? "EV" : layoutId;
}

export function createPhysicsConfig(spec, initial = {}) {
  if (spec.layout === "EV") return null;

  const count = spec.layout === "WK" ? Math.max(1, spec.cylinderCount) : spec.cylinderCount;
  const boreM = spec.boreMm / 1000;
  const strokeM = spec.strokeMm / 1000;
  const rodM = spec.rodMm / 1000;
  const bankAngleDeg = spec.bankAngleDeg;
  const bankAngleRad = bankAngleDeg * DEG;
  const cylinderCount = count;
  const layout = `${layoutPrefix(spec.layout)}${cylinderCount}`;
  const cycleRevolutions = spec.cycle === "2s" ? 1 : spec.cycle === "6s" ? 3 : spec.layout === "WK" ? 1 : 2;
  const cycleAngleRad = cycleRevolutions * 2 * Math.PI;
  const firingOrder = Array.from({ length: cylinderCount }, (_, index) => index);
  const bankAngles = Array.from({ length: cylinderCount }, (_, index) => {
    if (spec.layout === "V") return (index % 2 === 0 ? -1 : 1) * bankAngleRad / 2;
    if (spec.layout === "B" || spec.layout === "F") return (index % 2 === 0 ? -1 : 1) * Math.PI / 2;
    if (spec.layout === "W") return (-1.5 + (index % 4)) * bankAngleRad / 2;
    if (spec.layout === "W3" || spec.layout === "D") return (-1 + (index % 3)) * bankAngleRad / 2;
    if (spec.layout === "R") return 2 * Math.PI * index / cylinderCount;
    if (spec.layout === "X") return (-1.5 + (index % 4)) * bankAngleRad / 2;
    if (spec.layout === "H" || spec.layout === "U") return (index % 2 === 0 ? -1 : 1) * bankAngleRad / 2;
    return 0;
  });
  const cylinderConfigs = Array.from({ length: cylinderCount }, (_, index) => {
    const bankAngleRadForCylinder = bankAngles[index];
    const bankIndex = spec.layout === "R"
      ? 0
      : spec.layout === "W"
        ? index % 4
        : spec.layout === "W3" || spec.layout === "D"
          ? index % 3
          : spec.layout === "V" || spec.layout === "B" || spec.layout === "F"
            ? index % 2
            : 0;
    return {
      bankIndex,
      bankAngleRad: bankAngleRadForCylinder,
      bankOffsetRad: bankAngleRadForCylinder,
      crankPhaseRad: -index * cycleAngleRad / cylinderCount,
    };
  });

  const fuel = getFuel(spec.fuel);
  const aspiration = CATALOG.aspirations.find((entry) => entry.id === spec.aspiration) || CATALOG.aspirations[0];
  const boostPressurePa = ATM + Math.max(0, spec.boostPsi) * 6894.757293168;
  const valveCount = Math.max(1, Math.floor(spec.valvesPerCylinder / 2));
  const durationRad = spec.camDurationDeg * DEG;
  const liftM = spec.camLiftMm / 1000;
  const lsaRad = spec.lsaDeg * DEG;
  const intakeCenter = cycleAngleRad / 2 + lsaRad;
  const exhaustCenter = cycleAngleRad / 2 - lsaRad;
  const valve = (center, diameterMm) => ({
    openAngleRad: center - durationRad / 2,
    closeAngleRad: center + durationRad / 2,
    maxLiftM: liftM,
    valveDiameterM: Math.max(0.001, diameterMm / 1000),
    valveCount,
    dischargeCoefficient: 0.72,
  });

  const piston = getMaterial(spec.pistonMaterial);
  const rod = getMaterial(spec.rodMaterial);
  const crank = getMaterial(spec.crankMaterial);
  const displacementM3 = Math.PI / 4 * boreM * boreM * strokeM * cylinderCount;

  const config = {
    layout,
    cylinderCount,
    boreM,
    strokeM,
    conRodLengthM: rodM,
    compressionRatio: spec.compressionRatio,
    bankAngleRad,
    bankAngles,
    cylinders: cylinderConfigs,
    firingOrder,
    cycleRevolutions,
    initialRpm: clamp(Number(initial.rpm) || 0, 0, 30000),
    initialCrankAngleRad: Number(initial.crankAngleRad) || 0,
    crankInertiaKgM2: Math.max(0.015, displacementM3 * 55),
    flywheelInertiaKgM2: Math.max(0.025, displacementM3 * 45),
    manifoldVolumeM3: Math.max(0.001, displacementM3 * 0.8),
    throttleAreaM2: Math.max(0.0008, displacementM3 * 1.6),
    airFuelRatio: spec.afr || fuel.stoichAFr,
    fuelLowerHeatingValueJPerKg: Math.max(1e6, fuel.lowerHeatingMJkg * 1e6),
    fuelOctane: fuel.octane || spec.octaneOverride || 95,
    ignitionAdvanceRad: spec.ignitionAdvanceDeg * DEG,
    combustionDurationRad: clamp(spec.camDurationDeg * DEG * 0.22, 12 * DEG, 120 * DEG),
    volumetricEfficiency: clamp(0.88 + (spec.camDurationDeg - 220) / 1000, 0.55, 1.15),
    starterTorqueNm: Math.max(80, displacementM3 * 100000),
    coolantTempK: 363.15,
    oilTempK: 373.15,
    wallTemperatureK: 390,
    materialStrengthsPa: {
      conRodYieldPa: rod.yieldMPa * 1e6,
      wristPinYieldPa: piston.yieldMPa * 1e6,
      pistonYieldPa: piston.yieldMPa * 1e6,
      ringYieldPa: crank.yieldMPa * 0.75 * 1e6,
    },
    intakeValve: valve(intakeCenter, spec.intakeValveDiameterMm),
    exhaustValve: valve(exhaustCenter, spec.exhaustValveDiameterMm),
  };

  if (aspiration.kind === "turbo") {
    config.turbo = {
      wastegatePressurePa: boostPressurePa,
      compressorMap: {
        surgeKgPerS: 0.008,
        chokeKgPerS: Math.max(0.08, displacementM3 * 90),
        maxPressureRatio: Math.max(2, boostPressurePa / ATM + 0.5),
      },
    };
  } else if (aspiration.kind === "supercharger") {
    config.supercharger = {
      pressureRatio: Math.max(1, boostPressurePa / ATM),
      maxPressurePa: Math.max(ATM, boostPressurePa),
      bypassOpen: boostPressurePa <= ATM,
      efficiency: aspiration.id === "centrifugal" ? 0.72 : 0.62,
    };
  }

  return config;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
