(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.EnginePhysics = api;
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  "use strict";

  const PI = Math.PI;
  const TAU = 2 * PI;
  const DEG = PI / 180;
  const R_AIR = 287.05;
  const R_EXHAUST = 287.05;
  const CP_AIR = 1005;
  const CV_AIR = 718;
  const CP_EXHAUST = 1150;
  const CV_EXHAUST = 863;
  const CV_FUEL_VAPOR = 1700;
  const GAMMA_AIR = CP_AIR / CV_AIR;
  const GAMMA_EXHAUST = CP_EXHAUST / CV_EXHAUST;
  const ATM = 101325;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const finite = (x, label) => {
    if (!Number.isFinite(x)) throw new TypeError(`${label} must be a finite SI value`);
    return x;
  };
  const positive = (x, label, allowZero) => {
    finite(x, label);
    if (allowZero ? x < 0 : x <= 0) throw new RangeError(`${label} must be ${allowZero ? "nonnegative" : "positive"}`);
    return x;
  };
  const modulo = (x, period) => ((x % period) + period) % period;
  const deepCopy = (x) => {
    if (Array.isArray(x)) return x.map(deepCopy);
    if (ArrayBuffer.isView(x)) return new x.constructor(x);
    if (x && typeof x === "object") {
      const out = {};
      for (const key of Object.keys(x)) out[key] = deepCopy(x[key]);
      return out;
    }
    return x;
  };

  function normalizeValve(valve, label, defaultOpen, defaultClose) {
    const v = valve || {};
    const out = {
      openAngleRad: v.openAngleRad === undefined ? defaultOpen : finite(v.openAngleRad, `${label}.openAngleRad`),
      closeAngleRad: v.closeAngleRad === undefined ? defaultClose : finite(v.closeAngleRad, `${label}.closeAngleRad`),
      maxLiftM: v.maxLiftM === undefined ? 0.009 : positive(v.maxLiftM, `${label}.maxLiftM`, true),
      valveDiameterM: v.valveDiameterM === undefined ? 0.032 : positive(v.valveDiameterM, `${label}.valveDiameterM`),
      valveCount: v.valveCount === undefined ? 1 : positive(v.valveCount, `${label}.valveCount`),
      dischargeCoefficient: v.dischargeCoefficient === undefined ? 0.72 : positive(v.dischargeCoefficient, `${label}.dischargeCoefficient`, true),
    };
    if (!Number.isInteger(out.valveCount)) throw new RangeError(`${label}.valveCount must be an integer`);
    if (out.dischargeCoefficient > 1) throw new RangeError(`${label}.dischargeCoefficient cannot exceed 1`);
    return out;
  }

  function layoutDescription(config) {
    const layout = String(config.layout || "I4").toUpperCase();
    const match = /^([A-Z]+)[-_ ]?(\d+)$/.exec(layout);
    const aliases = {
      INLINE: "I", I: "I", V: "V", F: "F", FLAT: "F", BOXER: "B",
      B: "B", W: "W", W3: "W3", X: "X", H: "H", U: "U", SQ: "SQ",
      AX: "AX", R: "R", RADIAL: "R", OP: "OP", D: "D",
      WK: "WK", ROTARY: "WK", EV: "EV", ELECTRIC: "EV",
    };
    const type = match ? aliases[match[1]] || match[1] : aliases[layout] || "I";
    const defaultCount = match && match[2]
      ? Number(match[2])
      : type === "V" ? 8
        : type === "B" || type === "F" ? 4
          : type === "WK" ? 2
            : type === "R" ? 9
              : type === "EV" ? 0
                : 4;
    const count = config.cylinderCount === undefined ? defaultCount : config.cylinderCount;
    if (!["I", "V", "F", "B", "W", "W3", "X", "H", "U", "SQ", "AX", "R", "OP", "D", "WK", "EV"].includes(type)) {
      throw new RangeError(`Unsupported engine layout: ${layout}`);
    }
    if (type === "EV") {
      if (!Number.isInteger(count) || count < 0 || count > 64) throw new RangeError("EV cylinderCount must be an integer from 0 to 64");
    } else if (!Number.isInteger(count) || count < 1 || count > 64) {
      throw new RangeError("cylinderCount must be an integer from 1 to 64");
    }
    return { type, count, label: layout };
  }

  function makeCylinderConfigs(config, description) {
    const supplied = config.cylinders;
    if (supplied !== undefined && (!Array.isArray(supplied) || supplied.length !== description.count)) {
      throw new RangeError("cylinders must contain exactly cylinderCount configurations");
    }
    if (config.bankAngles !== undefined &&
        (!(Array.isArray(config.bankAngles) || ArrayBuffer.isView(config.bankAngles)) ||
         config.bankAngles.length !== description.count)) {
      throw new RangeError("bankAngles must contain one radian angle per cylinder");
    }
    const bankAngle = config.bankAngleRad === undefined ? (description.type === "V" ? 90 * DEG : PI) : finite(config.bankAngleRad, "bankAngleRad");
    const firingOrder = config.firingOrder || Array.from({ length: description.count }, (_, i) => i);
    if (!Array.isArray(firingOrder) || firingOrder.length !== description.count ||
        new Set(firingOrder).size !== description.count ||
        firingOrder.some((i) => !Number.isInteger(i) || i < 0 || i >= description.count)) {
      throw new RangeError("firingOrder must be a permutation of zero-based cylinder indices");
    }
    const fireRank = new Int32Array(description.count);
    firingOrder.forEach((cylinderIndex, rank) => { fireRank[cylinderIndex] = rank; });
    const cycleRad = (config.cycleRevolutions === undefined ? 2 : positive(config.cycleRevolutions, "cycleRevolutions")) * TAU;
    return Array.from({ length: description.count }, (_, index) => {
      const raw = supplied ? supplied[index] || {} : {};
      let bankIndex = raw.bankIndex;
      if (bankIndex === undefined) {
        if (description.type === "I" || description.type === "SQ" || description.type === "AX" || description.type === "OP" || description.type === "WK" || description.type === "EV") bankIndex = 0;
        else if (description.type === "V" || description.type === "F" || description.type === "B") bankIndex = index % 2;
        else if (description.type === "W3") bankIndex = index % 3;
        else if (description.type === "W" || description.type === "X" || description.type === "D") bankIndex = index % 4;
        else if (description.type === "H" || description.type === "U") bankIndex = index % 2;
        else bankIndex = 0;
      }
      if (!Number.isInteger(bankIndex) || bankIndex < 0 || bankIndex > 15) throw new RangeError(`cylinders[${index}].bankIndex is out of range`);
      let bankAngleRad;
      if (raw.bankAngleRad !== undefined) bankAngleRad = finite(raw.bankAngleRad, `cylinders[${index}].bankAngleRad`);
      else if (config.bankAngles) bankAngleRad = finite(config.bankAngles[index], `bankAngles[${index}]`);
      else if (description.type === "I" || description.type === "SQ" || description.type === "AX" || description.type === "OP" || description.type === "WK" || description.type === "EV") bankAngleRad = 0;
      else if (description.type === "F" || description.type === "B") bankAngleRad = bankIndex === 0 ? -PI / 2 : PI / 2;
      else if (description.type === "V") bankAngleRad = (bankIndex === 0 ? -1 : 1) * bankAngle / 2;
      else if (description.type === "R") bankAngleRad = TAU * index / Math.max(1, description.count);
      else if (description.type === "W" || description.type === "X") bankAngleRad = (-1.5 + bankIndex) * bankAngle / 2;
      else if (description.type === "W3" || description.type === "D") bankAngleRad = (-1 + bankIndex) * bankAngle / 2;
      else bankAngleRad = bankIndex === 0 ? -bankAngle / 2 : bankAngle / 2;
      const bankOffset = raw.bankOffsetRad === undefined
        ? 0
        : finite(raw.bankOffsetRad, `cylinders[${index}].bankOffsetRad`);
      const phase = raw.crankPhaseRad === undefined ? -fireRank[index] * cycleRad / description.count : finite(raw.crankPhaseRad, `cylinders[${index}].crankPhaseRad`);
      const bore = raw.boreM === undefined ? (config.boreM === undefined ? 0.086 : config.boreM) : raw.boreM;
      const stroke = raw.strokeM === undefined ? (config.strokeM === undefined ? 0.086 : config.strokeM) : raw.strokeM;
      const rod = raw.conRodLengthM === undefined ? (config.conRodLengthM === undefined ? 0.143 : config.conRodLengthM) : raw.conRodLengthM;
      positive(bore, `cylinders[${index}].boreM`);
      positive(stroke, `cylinders[${index}].strokeM`);
      positive(rod, `cylinders[${index}].conRodLengthM`);
      if (rod <= stroke / 2) throw new RangeError(`cylinders[${index}].conRodLengthM must exceed the crank radius`);
      const crankRadiusM = stroke / 2;
      const areaM2 = PI * bore * bore / 4;
      const displacementM3 = areaM2 * stroke;
      const compressionRatio = positive(
        raw.compressionRatio === undefined ? (config.compressionRatio === undefined ? 10 : config.compressionRatio) : raw.compressionRatio,
        `cylinders[${index}].compressionRatio`,
      );
      if (compressionRatio <= 1) throw new RangeError(`cylinders[${index}].compressionRatio must exceed 1`);
      const clearanceM3 = displacementM3 / (compressionRatio - 1);
      const intake = normalizeValve(raw.intakeValve || config.intakeValve, `cylinders[${index}].intakeValve`, -20 * DEG, 220 * DEG);
      const exhaust = normalizeValve(raw.exhaustValve || config.exhaustValve, `cylinders[${index}].exhaustValve`, 500 * DEG, 740 * DEG);
      return {
        index, name: raw.name || `Cylinder ${index + 1}`, bankIndex, bankAngleRad, bankOffset,
        crankPhaseRad: phase, localAngleRad: 0, cycleIndex: 0,
        boreM: bore, strokeM: stroke, rodM: rod, crankRadiusM, areaM2, displacementM3, clearanceM3,
        intake, exhaust,
        airMassKg: 0, fuelMassKg: 0, residualMassKg: 0, burnedFuelKg: 0,
        temperatureK: config.ambientTemperatureK || 298.15, pressurePa: ATM, volumeM3: clearanceM3,
        previousWiebe: 0, cycleFuelKg: 0, combustionIntensity: 0, exhaustPulseKgPerS: 0,
        peakPressurePa: ATM, failed: false, knocking: false, lastRodForceN: 0,
        rodStressPa: 0, wristPinStressPa: 0, pistonStressPa: 0, ringStressPa: 0,
        ringFlutterDisplacementM: 0, ringFlutterVelocityMPerS: 0,
      };
    });
  }

  function valveLiftAt(angle, valve, cycleRad) {
    finite(angle, "valve angle");
    positive(cycleRad, "cycleRad");
    if (!valve || typeof valve !== "object") throw new TypeError("valve configuration is required");
    finite(valve.openAngleRad, "valve.openAngleRad");
    finite(valve.closeAngleRad, "valve.closeAngleRad");
    positive(valve.maxLiftM, "valve.maxLiftM", true);
    if (valve.maxLiftM === 0) return 0;
    const start = modulo(valve.openAngleRad, cycleRad);
    const width = modulo(valve.closeAngleRad - valve.openAngleRad, cycleRad);
    if (width <= 1e-12) return 0;
    const phase = modulo(angle - start, cycleRad);
    if (phase >= width) return 0;
    return valve.maxLiftM * Math.sin(PI * phase / width) ** 2;
  }

  function compressibleMassFlow(pUp, tUp, pDown, area, cd, gasR, gamma) {
    positive(pUp, "upstream pressure");
    positive(tUp, "upstream temperature");
    positive(positive(pDown, "downstream pressure", true), "downstream pressure", true);
    positive(area, "orifice area", true);
    positive(cd, "discharge coefficient", true);
    positive(gasR, "specific gas constant");
    positive(gamma, "heat capacity ratio");
    if (cd > 1 || gamma <= 1) throw new RangeError("discharge coefficient must be at most 1 and gamma must exceed 1");
    if (area <= 0 || pUp <= 0 || tUp <= 0 || pDown >= pUp) return 0;
    const ratio = clamp(pDown / pUp, 0, 1);
    const critical = (2 / (gamma + 1)) ** (gamma / (gamma - 1));
    let flowFactor;
    if (ratio <= critical) {
      flowFactor = Math.sqrt(gamma / (gasR * tUp)) *
        (2 / (gamma + 1)) ** ((gamma + 1) / (2 * (gamma - 1)));
    } else {
      const term = Math.max(0, ratio ** (2 / gamma) - ratio ** ((gamma + 1) / gamma));
      flowFactor = Math.sqrt((2 * gamma / (gasR * tUp * (gamma - 1))) * term);
    }
    return cd * area * pUp * flowFactor;
  }

  function signedOrificeFlow(pA, tA, pB, tB, area, cd, gasR, gamma) {
    positive(pA, "side A pressure");
    positive(tA, "side A temperature");
    positive(pB, "side B pressure");
    positive(tB, "side B temperature");
    positive(area, "orifice area", true);
    positive(cd, "discharge coefficient", true);
    positive(gasR, "specific gas constant");
    positive(gamma, "heat capacity ratio");
    if (cd > 1 || gamma <= 1) throw new RangeError("discharge coefficient must be at most 1 and gamma must exceed 1");
    if (pA === pB || area <= 0) return 0;
    return pA > pB
      ? compressibleMassFlow(pA, tA, pB, area, cd, gasR, gamma)
      : -compressibleMassFlow(pB, tB, pA, area, cd, gasR, gamma);
  }

  function wiebeFraction(thetaRad, durationRad, a, m) {
    finite(thetaRad, "combustion angle");
    positive(durationRad, "combustion duration");
    positive(a, "Wiebe a");
    positive(m, "Wiebe m", true);
    if (thetaRad <= 0) return 0;
    const x = thetaRad / durationRad;
    if (x >= 8) return 1;
    return 1 - Math.exp(-a * x ** (m + 1));
  }

  class EnginePhysics {
    constructor(input) {
      if (!input || typeof input !== "object") throw new TypeError("An engine configuration object is required");
      this.config = deepCopy(input);
      this.layout = layoutDescription(input);
      this.ambientTemperatureK = positive(input.ambientTemperatureK === undefined ? 298.15 : input.ambientTemperatureK, "ambientTemperatureK");
      this.ambientPressurePa = positive(input.ambientPressurePa === undefined ? ATM : input.ambientPressurePa, "ambientPressurePa");
      this.cycleRevolutions = positive(input.cycleRevolutions === undefined ? 2 : input.cycleRevolutions, "cycleRevolutions");
      this.cycleAngleRad = TAU * this.cycleRevolutions;
      this.cylinders = makeCylinderConfigs(input, this.layout);
      this.bankAngles = Float64Array.from(this.cylinders, (cylinder) => cylinder.bankAngleRad);
      this.crankAngleRad = finite(input.initialCrankAngleRad === undefined ? 0 : input.initialCrankAngleRad, "initialCrankAngleRad");
      this.angularVelocityRadPerS = positive(input.initialRpm === undefined ? 0 : input.initialRpm, "initialRpm", true) * TAU / 60;
      this.crankInertiaKgM2 = positive(input.crankInertiaKgM2 === undefined ? 0.12 : input.crankInertiaKgM2, "crankInertiaKgM2", true);
      this.flywheelInertiaKgM2 = positive(input.flywheelInertiaKgM2 === undefined ? 0.08 : input.flywheelInertiaKgM2, "flywheelInertiaKgM2", true);
      if (this.crankInertiaKgM2 + this.flywheelInertiaKgM2 <= 0) throw new RangeError("Total rotational inertia must be positive");
      this.totalInertiaKgM2 = this.crankInertiaKgM2 + this.flywheelInertiaKgM2;
      this.atmosphericPressurePa = this.ambientPressurePa;
      this.manifoldVolumeM3 = positive(input.manifoldVolumeM3 === undefined ? 0.004 : input.manifoldVolumeM3, "manifoldVolumeM3");
      this.throttleAreaM2 = positive(input.throttleAreaM2 === undefined ? 0.0008 : input.throttleAreaM2, "throttleAreaM2");
      this.throttleCoefficient = clamp(input.throttleCoefficient === undefined ? 0.82 : positive(input.throttleCoefficient, "throttleCoefficient", true), 0, 1);
      this.manifoldTemperatureK = this.ambientTemperatureK;
      this.manifoldPressurePa = this.ambientPressurePa;
      this.manifoldMassKg = this.manifoldPressurePa * this.manifoldVolumeM3 / (R_AIR * this.manifoldTemperatureK);
      this.exhaustPressurePa = positive(input.exhaustPressurePa === undefined
        ? (input.turbo ? this.ambientPressurePa * 1.5 : this.ambientPressurePa)
        : input.exhaustPressurePa, "exhaustPressurePa");
      this.exhaustTemperatureK = positive(input.exhaustTemperatureK === undefined ? 750 : input.exhaustTemperatureK, "exhaustTemperatureK");
      this.airFuelRatio = positive(input.airFuelRatio === undefined ? 14.7 : input.airFuelRatio, "airFuelRatio");
      this.volumetricEfficiency = clamp(input.volumetricEfficiency === undefined ? 0.9 : positive(input.volumetricEfficiency, "volumetricEfficiency"), 0.1, 1.5);
      this.fuelLowerHeatingValueJPerKg = positive(input.fuelLowerHeatingValueJPerKg === undefined ? 44e6 : input.fuelLowerHeatingValueJPerKg, "fuelLowerHeatingValueJPerKg");
      this.fuelVaporCvJPerKgK = positive(
        input.fuelVaporCvJPerKgK === undefined ? CV_FUEL_VAPOR : input.fuelVaporCvJPerKgK,
        "fuelVaporCvJPerKgK",
      );
      this.fuelOctane = positive(input.fuelOctane === undefined ? 95 : input.fuelOctane, "fuelOctane");
      this.knockPressurePa = positive(input.knockPressurePa === undefined ? 2e6 : input.knockPressurePa, "knockPressurePa");
      this.ignitionAdvanceRad = finite(input.ignitionAdvanceRad === undefined ? 20 * DEG : input.ignitionAdvanceRad, "ignitionAdvanceRad");
      this.wiebeA = positive(input.wiebeA === undefined ? 5 : input.wiebeA, "wiebeA");
      this.wiebeM = positive(input.wiebeM === undefined ? 2 : input.wiebeM, "wiebeM", true);
      this.combustionDurationRad = positive(input.combustionDurationRad === undefined ? 50 * DEG : input.combustionDurationRad, "combustionDurationRad");
      this.gamma = positive(input.gamma === undefined ? GAMMA_AIR : input.gamma, "gamma");
      if (this.gamma <= 1) throw new RangeError("gamma must exceed 1");
      this.gasConstantJPerKgK = positive(input.gasConstantJPerKgK === undefined ? R_AIR : input.gasConstantJPerKgK, "gasConstantJPerKgK");
      this.exhaustGamma = positive(input.exhaustGamma === undefined ? GAMMA_EXHAUST : input.exhaustGamma, "exhaustGamma");
      if (this.exhaustGamma <= 1) throw new RangeError("exhaustGamma must exceed 1");
      this.exhaustGasConstantJPerKgK = positive(
        input.exhaustGasConstantJPerKgK === undefined ? R_EXHAUST : input.exhaustGasConstantJPerKgK,
        "exhaustGasConstantJPerKgK",
      );
      this.cvJPerKgK = positive(input.cvJPerKgK === undefined ? CV_AIR : input.cvJPerKgK, "cvJPerKgK");
      this.wallTemperatureK = positive(input.wallTemperatureK === undefined ? 390 : input.wallTemperatureK, "wallTemperatureK");
      this.wallHeatCapacityJPerK = positive(input.wallHeatCapacityJPerK === undefined ? 18000 : input.wallHeatCapacityJPerK, "wallHeatCapacityJPerK");
      this.wallCoolantConductanceWPerK = positive(input.wallCoolantConductanceWPerK === undefined ? 500 : input.wallCoolantConductanceWPerK, "wallCoolantConductanceWPerK", true);
      this.coolantTempK = positive(input.coolantTempK === undefined ? 363.15 : input.coolantTempK, "coolantTempK");
      this.oilTempK = positive(input.oilTempK === undefined ? 373.15 : input.oilTempK, "oilTempK");
      this.blockMassKg = positive(input.blockMassKg === undefined ? 80 : input.blockMassKg, "blockMassKg");
      this.starterTorqueNm = positive(input.starterTorqueNm === undefined ? 80 : input.starterTorqueNm, "starterTorqueNm", true);
      this.starterEnabled = Boolean(input.starterEnabled);
      this.dynamometerLoadNm = positive(input.dynamometerLoadNm === undefined ? 0 : input.dynamometerLoadNm, "dynamometerLoadNm", true);
      this.coolantHeatCapacityJPerK = positive(input.coolantHeatCapacityJPerK === undefined ? 120000 : input.coolantHeatCapacityJPerK, "coolantHeatCapacityJPerK");
      this.oilHeatCapacityJPerK = positive(input.oilHeatCapacityJPerK === undefined ? 18000 : input.oilHeatCapacityJPerK, "oilHeatCapacityJPerK");
      this.coolantCoolingWPerK = positive(input.coolantCoolingWPerK === undefined ? 180 : input.coolantCoolingWPerK, "coolantCoolingWPerK", true);
      this.oilCoolingWPerK = positive(input.oilCoolingWPerK === undefined ? 35 : input.oilCoolingWPerK, "oilCoolingWPerK", true);
      this.pistonMassKg = positive(input.pistonMassKg === undefined ? 0.45 : input.pistonMassKg, "pistonMassKg");
      this.conRodReciprocatingMassKg = positive(input.conRodReciprocatingMassKg === undefined ? 0.25 : input.conRodReciprocatingMassKg, "conRodReciprocatingMassKg", true);
      this.conRodAreaM2 = positive(input.conRodAreaM2 === undefined ? 0.00035 : input.conRodAreaM2, "conRodAreaM2");
      this.wristPinAreaM2 = positive(input.wristPinAreaM2 === undefined ? 0.00012 : input.wristPinAreaM2, "wristPinAreaM2");
      this.ringMassKg = positive(input.ringMassKg === undefined ? 0.012 : input.ringMassKg, "ringMassKg");
      this.ringFlutterLimitM = positive(input.ringFlutterLimitM === undefined ? 0.001 : input.ringFlutterLimitM, "ringFlutterLimitM");
      this.ringRadialThicknessM = positive(input.ringRadialThicknessM === undefined ? 0.003 : input.ringRadialThicknessM, "ringRadialThicknessM");
      this.ringAxialWidthM = positive(input.ringAxialWidthM === undefined ? 0.0012 : input.ringAxialWidthM, "ringAxialWidthM");
      this.ringSpringStiffnessNPerM = positive(input.ringSpringStiffnessNPerM === undefined ? 2e7 : input.ringSpringStiffnessNPerM, "ringSpringStiffnessNPerM");
      this.ringDampingNsPerM = positive(input.ringDampingNsPerM === undefined ? 30 : input.ringDampingNsPerM, "ringDampingNsPerM", true);
      this.ringNaturalFrequencyRadPerS = finite(
        Math.sqrt(this.ringSpringStiffnessNPerM / this.ringMassKg),
        "ring natural frequency",
      );
      this.ringDampingRatePerS = finite(
        this.ringDampingNsPerM / (2 * this.ringMassKg),
        "ring damping rate",
      );
      this.materialStrengthsPa = {
        conRodYieldPa: positive(input.materialStrengthsPa?.conRodYieldPa ?? 8e8, "materialStrengthsPa.conRodYieldPa"),
        wristPinYieldPa: positive(input.materialStrengthsPa?.wristPinYieldPa ?? 7e8, "materialStrengthsPa.wristPinYieldPa"),
        pistonYieldPa: positive(input.materialStrengthsPa?.pistonYieldPa ?? 3e8, "materialStrengthsPa.pistonYieldPa"),
        ringYieldPa: positive(input.materialStrengthsPa?.ringYieldPa ?? 6e8, "materialStrengthsPa.ringYieldPa"),
      };
      this.friction = {
        basePa: positive(input.friction?.basePa ?? 40000, "friction.basePa", true),
        peakPressureCoefficient: positive(input.friction?.peakPressureCoefficient ?? 0.005, "friction.peakPressureCoefficient", true),
        meanSpeedCoefficientPaPerMps: positive(input.friction?.meanSpeedCoefficientPaPerMps ?? 9000, "friction.meanSpeedCoefficientPaPerMps", true),
        speedSquaredCoefficientPaPerMps2: positive(input.friction?.speedSquaredCoefficientPaPerMps2 ?? 0, "friction.speedSquaredCoefficientPaPerMps2", true),
        referenceOilTempK: positive(input.friction?.referenceOilTempK ?? 373.15, "friction.referenceOilTempK"),
        viscosityActivationK: positive(input.friction?.viscosityActivationK ?? 1800, "friction.viscosityActivationK", true),
      };
      this.turbo = input.turbo ? this._makeTurbo(input.turbo) : null;
      this.supercharger = input.supercharger ? this._makeSupercharger(input.supercharger) : null;
      this.timeS = 0;
      this.brokenParts = [];
      this.knockEvents = [];
      this.totalTorqueNm = 0;
      this.netTorqueNm = 0;
      this.throttle = 0;
      this.lastCombustionPowerW = 0;
      this.exhaustMassFlowKgPerS = 0;
      this.intakeMassFlowKgPerS = 0;
      this.blockVibrationVector = { x: 0, y: 0 };
      this.mountForceVectorN = { x: 0, y: 0 };
      this.lastSubstepCount = 0;
      this.maxObservedSubstepAngleRad = 0;
      this.meanPistonSpeedMPerS = 0;
      this.frictionMeanEffectivePressurePa = 0;
      this._lastTelemetry = null;
      for (const cylinder of this.cylinders) this._initializeCylinder(cylinder);
    }

    _makeTurbo(turbo) {
      const t = {
        inertiaKgM2: positive(turbo.inertiaKgM2 ?? 1.5e-5, "turbo.inertiaKgM2"),
        wheelRadiusM: positive(turbo.wheelRadiusM ?? 0.035, "turbo.wheelRadiusM"),
        maxSpeedRadPerS: positive(turbo.maxSpeedRadPerS ?? 22000, "turbo.maxSpeedRadPerS"),
        compressorEfficiency: clamp(positive(turbo.compressorEfficiency ?? 0.72, "turbo.compressorEfficiency"), 0.1, 0.9),
        turbineEfficiency: clamp(positive(turbo.turbineEfficiency ?? 0.68, "turbo.turbineEfficiency"), 0.1, 0.9),
        turbineAreaM2: positive(turbo.turbineAreaM2 ?? 0.0002, "turbo.turbineAreaM2"),
        wastegatePressurePa: positive(turbo.wastegatePressurePa ?? 180000, "turbo.wastegatePressurePa"),
        wastegateAreaM2: positive(turbo.wastegateAreaM2 ?? 0.00015, "turbo.wastegateAreaM2", true),
        compressorMap: turbo.compressorMap || { surgeKgPerS: 0.015, chokeKgPerS: 0.35, maxPressureRatio: 2.5 },
        shaftSpeedRadPerS: positive(turbo.initialSpeedRadPerS ?? 0, "turbo.initialSpeedRadPerS", true),
        compressorPressurePa: this.ambientPressurePa,
        compressorTemperatureK: this.ambientTemperatureK,
        compressorMassFlowKgPerS: 0,
        surge: false,
        wastegateOpen: false,
      };
      positive(t.compressorMap.surgeKgPerS, "turbo.compressorMap.surgeKgPerS");
      positive(t.compressorMap.chokeKgPerS, "turbo.compressorMap.chokeKgPerS");
      positive(t.compressorMap.maxPressureRatio, "turbo.compressorMap.maxPressureRatio");
      return t;
    }

    _makeSupercharger(supercharger) {
      return {
        pressureRatio: positive(supercharger.pressureRatio ?? 1.35, "supercharger.pressureRatio"),
        efficiency: clamp(positive(supercharger.efficiency ?? 0.65, "supercharger.efficiency"), 0.1, 0.9),
        driveRatio: positive(supercharger.driveRatio ?? 1.2, "supercharger.driveRatio"),
        bypassOpen: supercharger.bypassOpen === undefined ? true : Boolean(supercharger.bypassOpen),
        maxPressurePa: positive(supercharger.maxPressurePa ?? 220000, "supercharger.maxPressurePa"),
      };
    }

    _initializeCylinder(cylinder) {
      const initialKinematics = this.kinematics(cylinder.index, this.crankAngleRad);
      cylinder.volumeM3 = initialKinematics.volumeM3;
      const mass = this.ambientPressurePa * cylinder.volumeM3 / (this.gasConstantJPerKgK * this.ambientTemperatureK);
      cylinder.airMassKg = mass * this.volumetricEfficiency;
      cylinder.residualMassKg = mass - cylinder.airMassKg;
      cylinder.localAngleRad = modulo(this.crankAngleRad - cylinder.crankPhaseRad, this.cycleAngleRad);
      cylinder.temperatureK = this.ambientTemperatureK;
      cylinder.pressurePa = (cylinder.airMassKg + cylinder.residualMassKg) * this.gasConstantJPerKgK * cylinder.temperatureK / cylinder.volumeM3;
      cylinder.peakPressurePa = cylinder.pressurePa;
      const ignitionTheta = this.cycleAngleRad - this.ignitionAdvanceRad;
      cylinder.cycleIndex = Math.floor((this.crankAngleRad - cylinder.crankPhaseRad - ignitionTheta) / this.cycleAngleRad);
      cylinder.intakeValveLiftM = valveLiftAt(cylinder.localAngleRad, cylinder.intake, this.cycleAngleRad);
      cylinder.exhaustValveLiftM = valveLiftAt(cylinder.localAngleRad, cylinder.exhaust, this.cycleAngleRad);
      cylinder.exhaustPulseKgPerS = 0;
      cylinder.combustionIntensity = 0;
    }

    compressionRatioFor(cylinder) {
      return (cylinder.displacementM3 + cylinder.clearanceM3) / cylinder.clearanceM3;
    }

    get rpm() {
      return this.angularVelocityRadPerS * 60 / TAU;
    }

    get horsepower() {
      return this.totalTorqueNm * this.angularVelocityRadPerS / 745.6998715822702;
    }

    setLiveParameters(parameters) {
      const live = parameters || {};
      if (live.throttle !== undefined) this.throttle = clamp(finite(live.throttle, "throttle"), 0, 1);
      if (live.dynamometerLoadNm !== undefined) this.setDynamometerLoad(live.dynamometerLoadNm);
      if (live.ignitionAdvanceRad !== undefined) this.ignitionAdvanceRad = finite(live.ignitionAdvanceRad, "ignitionAdvanceRad");
      if (live.starterEnabled !== undefined) this.starterEnabled = Boolean(live.starterEnabled);
      if (live.boostPressurePa !== undefined) {
        const target = positive(live.boostPressurePa, "boostPressurePa");
        if (this.turbo) this.turbo.wastegatePressurePa = target;
        if (this.supercharger) {
          this.supercharger.maxPressurePa = target;
          this.supercharger.pressureRatio = Math.max(1, target / this.ambientPressurePa);
          this.supercharger.bypassOpen = target <= this.ambientPressurePa;
        }
      }
      return this;
    }

    kinematics(cylinderIndex, crankAngleRad) {
      const c = this._cylinder(cylinderIndex);
      const theta = finite(crankAngleRad, "crankAngleRad") - c.crankPhaseRad;
      const r = c.crankRadiusM, l = c.rodM, omega = this.angularVelocityRadPerS;
      const sin = Math.sin(theta), cos = Math.cos(theta);
      const root = Math.sqrt(Math.max(Number.EPSILON, l * l - (r * sin) ** 2));
      const wristDistance = r * cos + root;
      const beta = Math.asin(clamp((r / l) * sin, -1, 1));
      const acceleration = r * omega * omega * (cos + (r / l) * Math.cos(2 * theta));
      const dxDTheta = -r * sin - r * r * sin * cos / root;
      const velocity = dxDTheta * omega;
      const volume = c.clearanceM3 + c.areaM2 * (l + r - wristDistance);
      const crankPinX = r * Math.sin(theta);
      const crankPinY = r * Math.cos(theta);
      return { thetaRad: theta, crankPinX, crankPinY, wristPinDistanceM: wristDistance, conRodAngleRad: beta, volumeM3: volume, pistonVelocityMPerS: velocity, pistonAccelerationMPerS2: acceleration };
    }

    _cylinder(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.cylinders.length) throw new RangeError("cylinderIndex is out of range");
      return this.cylinders[index];
    }

    _valveArea(valve, lift) {
      const throat = PI * valve.valveDiameterM ** 2 / 4 * valve.valveCount;
      return Math.min(throat, PI * valve.valveDiameterM * lift * valve.valveCount);
    }

    _wallHeatTransfer(cylinder, kin, pressurePa, temperatureK) {
      const bore = cylinder.boreM;
      const meanSpeed = 2 * cylinder.strokeM * Math.abs(this.angularVelocityRadPerS) / PI;
      const maximumVolume = cylinder.clearanceM3 + cylinder.displacementM3;
      const motoredPa = this.manifoldPressurePa *
        (maximumVolume / Math.max(kin.volumeM3, 1e-12)) ** this.gamma;
      const characteristicVelocity = Math.max(0.1, 2.28 * meanSpeed + 0.00324 *
        (cylinder.displacementM3 * this.ambientTemperatureK / (this.ambientPressurePa * Math.max(kin.volumeM3, 1e-12))) *
        (pressurePa - motoredPa));
      const pressureKPa = Math.max(1, pressurePa / 1000);
      const hWPerM2K = 3.26 * bore ** -0.2 * pressureKPa ** 0.8 * temperatureK ** -0.55 * characteristicVelocity ** 0.8;
      const chamberArea = 2 * cylinder.areaM2 + PI * bore * cylinder.strokeM;
      return hWPerM2K * chamberArea * (temperatureK - this.wallTemperatureK);
    }

    _combustion(cylinder, kin, thetaUnwrapped, dt) {
      const ignitionTheta = this.cycleAngleRad - this.ignitionAdvanceRad;
      const cycleIndex = Math.floor((thetaUnwrapped - ignitionTheta) / this.cycleAngleRad);
      let fuelAddedKg = 0;
      if (cycleIndex !== cylinder.cycleIndex) {
        cylinder.cycleIndex = cycleIndex;
        const trappedAir = Math.max(0, cylinder.airMassKg);
        cylinder.cycleFuelKg = trappedAir / this.airFuelRatio;
        cylinder.fuelMassKg = cylinder.cycleFuelKg;
        fuelAddedKg = cylinder.cycleFuelKg;
        cylinder.previousWiebe = 0;
      }
      const elapsedAngle = modulo(thetaUnwrapped - ignitionTheta, this.cycleAngleRad);
      const xb = wiebeFraction(elapsedAngle, this.combustionDurationRad, this.wiebeA, this.wiebeM);
      const deltaX = Math.max(0, xb - cylinder.previousWiebe);
      const burned = Math.min(cylinder.fuelMassKg, cylinder.cycleFuelKg * deltaX);
      cylinder.previousWiebe = Math.max(cylinder.previousWiebe, xb);
      cylinder.fuelMassKg = Math.max(0, cylinder.fuelMassKg - burned);
      cylinder.burnedFuelKg += burned;
      cylinder.combustionIntensity = clamp((1 - xb) * (elapsedAngle < this.combustionDurationRad ? 1 : 0), 0, 1);
      const heatJ = burned * this.fuelLowerHeatingValueJPerKg;
      const gasTemperature = cylinder.temperatureK;
      const autoIgnitionK = 950 + 2.5 * (this.fuelOctane - 90);
      const endGasTemperatureK = gasTemperature * (Math.max(1, cylinder.pressurePa) /
        Math.max(1, this.manifoldPressurePa)) ** ((this.gamma - 1) / this.gamma);
      const knocking = endGasTemperatureK >= autoIgnitionK && cylinder.pressurePa >= this.knockPressurePa;
      if (knocking && !cylinder.knocking) {
        this.knockEvents.push({ cylinderIndex: cylinder.index, timeS: this.timeS, temperatureK: endGasTemperatureK, pressurePa: cylinder.pressurePa });
      }
      cylinder.knocking = knocking;
      return { heatJ, fuelAddedKg };
    }

    _fail(cylinder, part, stressPa, yieldPa) {
      if (stressPa <= yieldPa || this.brokenParts.some((entry) => entry.cylinderIndex === cylinder.index && entry.part === part)) return;
      const failure = { part, cylinderIndex: cylinder.index, timeS: this.timeS, stressPa, yieldPa };
      this.brokenParts.push(failure);
      cylinder.failed = true;
      cylinder.pressurePa = this.manifoldPressurePa;
      cylinder.airMassKg = this.manifoldMassKg * cylinder.displacementM3 / this.manifoldVolumeM3;
      cylinder.fuelMassKg = 0;
      cylinder.cycleFuelKg = 0;
      cylinder.combustionIntensity = 0;
    }

    _updateCylinder(cylinder, crankAngleRad, deltaAngleRad, dt, manifoldInletPa, turboBackpressurePa) {
      const thetaBefore = crankAngleRad - cylinder.crankPhaseRad;
      const thetaAfter = thetaBefore + deltaAngleRad;
      const kin = this.kinematics(cylinder.index, crankAngleRad + deltaAngleRad);
      const forceKin = this.kinematics(cylinder.index, crankAngleRad + deltaAngleRad * 0.5);
      const oldVolume = cylinder.volumeM3;
      const volume = kin.volumeM3;
      const dVolume = volume - oldVolume;
      cylinder.volumeM3 = volume;
      if (cylinder.failed) {
        cylinder.pressurePa = this.manifoldPressurePa;
        cylinder.temperatureK = this.manifoldTemperatureK;
        cylinder.intakeValveLiftM = valveLiftAt(modulo(thetaAfter, this.cycleAngleRad), cylinder.intake, this.cycleAngleRad);
        cylinder.exhaustValveLiftM = valveLiftAt(modulo(thetaAfter, this.cycleAngleRad), cylinder.exhaust, this.cycleAngleRad);
        cylinder.exhaustPulseKgPerS = 0;
        return { torqueNm: 0, fxN: 0, fyN: 0, heatW: 0, exhaustKgPerS: 0, intakeKgPerS: 0, kin };
      }

      const localAngle = modulo(thetaAfter, this.cycleAngleRad);
      const intakeLift = valveLiftAt(localAngle, cylinder.intake, this.cycleAngleRad);
      const exhaustLift = valveLiftAt(localAngle, cylinder.exhaust, this.cycleAngleRad);
      cylinder.intakeValveLiftM = intakeLift;
      cylinder.exhaustValveLiftM = exhaustLift;
      const intakeArea = this._valveArea(cylinder.intake, intakeLift);
      const exhaustArea = this._valveArea(cylinder.exhaust, exhaustLift);
      const gasMass = Math.max(1e-10, cylinder.airMassKg + cylinder.residualMassKg);
      const pressure = gasMass * this.gasConstantJPerKgK * cylinder.temperatureK / Math.max(volume, 1e-12);
      cylinder.pressurePa = Math.max(1000, pressure);
      const inletFlow = signedOrificeFlow(manifoldInletPa, this.manifoldTemperatureK, cylinder.pressurePa,
        cylinder.temperatureK, intakeArea, cylinder.intake.dischargeCoefficient, R_AIR, GAMMA_AIR);
      const exhaustFlow = signedOrificeFlow(cylinder.pressurePa, cylinder.temperatureK, turboBackpressurePa,
        this.exhaustTemperatureK, exhaustArea, cylinder.exhaust.dischargeCoefficient,
        this.exhaustGasConstantJPerKgK, this.exhaustGamma);

      let intakeMdot = inletFlow;
      let exhaustMdot = exhaustFlow;
      const requestedOutflow = Math.max(0, -intakeMdot) + Math.max(0, exhaustMdot);
      const availableOutflow = gasMass / Math.max(dt, 1e-12);
      if (requestedOutflow > availableOutflow) {
        const scale = availableOutflow / requestedOutflow;
        if (intakeMdot < 0) intakeMdot *= scale;
        if (exhaustMdot > 0) exhaustMdot *= scale;
      }
      const dm = (intakeMdot - exhaustMdot) * dt;
      const intakeEnthalpyW = intakeMdot >= 0
        ? intakeMdot * CP_AIR * this.manifoldTemperatureK
        : intakeMdot * CP_AIR * cylinder.temperatureK;
      const exhaustEnthalpyW = exhaustMdot >= 0
        ? exhaustMdot * CP_EXHAUST * cylinder.temperatureK
        : exhaustMdot * CP_EXHAUST * this.exhaustTemperatureK;

      if (intakeMdot > 0) cylinder.airMassKg += intakeMdot * dt;
      else if (intakeMdot < 0) cylinder.airMassKg = Math.max(0, cylinder.airMassKg + intakeMdot * dt);
      if (exhaustMdot > 0) {
        const removed = Math.min(cylinder.residualMassKg + cylinder.airMassKg, exhaustMdot * dt);
        const residualRemoved = Math.min(cylinder.residualMassKg, removed);
        cylinder.residualMassKg -= residualRemoved;
        cylinder.airMassKg = Math.max(0, cylinder.airMassKg - (removed - residualRemoved));
      } else if (exhaustMdot < 0) {
        cylinder.residualMassKg += -exhaustMdot * dt;
      }

      const combustion = this._combustion(cylinder, kin, thetaAfter, dt);
      cylinder.residualMassKg += combustion.fuelAddedKg;
      const qWallW = this._wallHeatTransfer(cylinder, kin, cylinder.pressurePa, cylinder.temperatureK);
      const internalEnergy = gasMass * this.cvJPerKgK * cylinder.temperatureK;
      const fuelSensibleEnergy = combustion.fuelAddedKg * this.fuelVaporCvJPerKgK * this.manifoldTemperatureK;
      const energyDelta = (intakeEnthalpyW - exhaustEnthalpyW) * dt + combustion.heatJ + fuelSensibleEnergy -
        cylinder.pressurePa * dVolume - qWallW * dt;
      const newMass = Math.max(1e-9, gasMass + dm + combustion.fuelAddedKg);
      const newEnergy = Math.max(newMass * this.cvJPerKgK * 150, internalEnergy + energyDelta);
      cylinder.temperatureK = clamp(newEnergy / (newMass * this.cvJPerKgK), 150, 5000);
      cylinder.pressurePa = newMass * this.gasConstantJPerKgK * cylinder.temperatureK / Math.max(volume, 1e-12);
      cylinder.peakPressurePa = Math.max(cylinder.peakPressurePa, cylinder.pressurePa);
      cylinder.exhaustPulseKgPerS = Math.max(0, exhaustMdot);

      const theta = forceKin.thetaRad;
      const r = cylinder.crankRadiusM, l = cylinder.rodM;
      const acceleration = forceKin.pistonAccelerationMPerS2;
      const gasForceN = (cylinder.pressurePa - this.ambientPressurePa) * cylinder.areaM2;
      const recipMass = this.pistonMassKg + this.conRodReciprocatingMassKg;
      const axialForceN = gasForceN - recipMass * acceleration;
      const sin = Math.sin(theta), cos = Math.cos(theta);
      const root = Math.sqrt(Math.max(Number.EPSILON, l * l - (r * sin) ** 2));
      const pistonTravelDerivativeMPerRad = r * sin + r * r * sin * cos / root;
      const torqueNm = axialForceN * pistonTravelDerivativeMPerRad;
      const directionX = -Math.sin(cylinder.bankAngleRad), directionY = Math.cos(cylinder.bankAngleRad);
      const forceX = axialForceN * directionX, forceY = axialForceN * directionY;
      const rodForceN = axialForceN / Math.max(0.1, Math.cos(forceKin.conRodAngleRad));
      cylinder.lastRodForceN = rodForceN;
      cylinder.rodStressPa = Math.abs(rodForceN) / this.conRodAreaM2;
      cylinder.wristPinStressPa = Math.abs(rodForceN) / this.wristPinAreaM2;
      cylinder.pistonStressPa = Math.abs(gasForceN) / cylinder.areaM2;
      this._fail(cylinder, "connectingRod", cylinder.rodStressPa, this.materialStrengthsPa.conRodYieldPa);
      this._fail(cylinder, "wristPin", cylinder.wristPinStressPa, this.materialStrengthsPa.wristPinYieldPa);
      this._fail(cylinder, "piston", cylinder.pistonStressPa, this.materialStrengthsPa.pistonYieldPa);
      const ringPressureForceN = Math.max(0, cylinder.pressurePa - this.ambientPressurePa) *
        PI * cylinder.boreM * this.ringAxialWidthM;
      const ringForceN = ringPressureForceN - this.ringMassKg * acceleration;
      const ringEquilibriumM = ringForceN / this.ringSpringStiffnessNPerM;
      const initialDisplacementM = cylinder.ringFlutterDisplacementM - ringEquilibriumM;
      const initialVelocityMPerS = cylinder.ringFlutterVelocityMPerS;
      const alpha = this.ringDampingRatePerS;
      const omega = this.ringNaturalFrequencyRadPerS;
      const discriminant = alpha * alpha - omega * omega;
      if (discriminant < -omega * omega * 1e-12) {
        const dampedOmega = Math.sqrt(-discriminant);
        const decay = Math.exp(-alpha * dt);
        const sine = Math.sin(dampedOmega * dt);
        const cosine = Math.cos(dampedOmega * dt);
        const coefficient = (initialVelocityMPerS + alpha * initialDisplacementM) / dampedOmega;
        const displacement = decay * (
          initialDisplacementM * cosine + coefficient * sine
        );
        cylinder.ringFlutterVelocityMPerS = decay * (
          initialVelocityMPerS * cosine -
          (alpha * initialVelocityMPerS + omega * omega * initialDisplacementM) / dampedOmega * sine
        );
        cylinder.ringFlutterDisplacementM = ringEquilibriumM + displacement;
      } else if (discriminant > omega * omega * 1e-12) {
        const root = Math.sqrt(discriminant);
        const slowRate = -(omega * omega) / (alpha + root);
        const fastRate = -alpha - root;
        const slowAmplitude = (initialVelocityMPerS - fastRate * initialDisplacementM) /
          (slowRate - fastRate);
        const fastAmplitude = initialDisplacementM - slowAmplitude;
        const slowDecay = Math.exp(slowRate * dt);
        const fastDecay = Math.exp(fastRate * dt);
        cylinder.ringFlutterDisplacementM = ringEquilibriumM +
          slowAmplitude * slowDecay + fastAmplitude * fastDecay;
        cylinder.ringFlutterVelocityMPerS =
          slowRate * slowAmplitude * slowDecay + fastRate * fastAmplitude * fastDecay;
      } else {
        const coefficient = initialVelocityMPerS + alpha * initialDisplacementM;
        const decay = Math.exp(-alpha * dt);
        cylinder.ringFlutterDisplacementM = ringEquilibriumM +
          (initialDisplacementM + coefficient * dt) * decay;
        cylinder.ringFlutterVelocityMPerS =
          (initialVelocityMPerS - alpha * coefficient * dt) * decay;
      }
      const ringAccelerationMPerS2 = (
        ringForceN - this.ringSpringStiffnessNPerM * cylinder.ringFlutterDisplacementM -
        this.ringDampingNsPerM * cylinder.ringFlutterVelocityMPerS
      ) / this.ringMassKg;
      const ringHoopStressPa = Math.abs(cylinder.pressurePa - this.ambientPressurePa) *
        cylinder.boreM / (2 * this.ringRadialThicknessM);
      const ringStressPa = Math.max(ringHoopStressPa,
        this.ringMassKg * Math.abs(ringAccelerationMPerS2) /
        (2 * PI * cylinder.boreM * this.ringAxialWidthM));
      cylinder.ringStressPa = ringStressPa;
      this._fail(cylinder, "ringFlutter",
        Math.abs(cylinder.ringFlutterDisplacementM) > this.ringFlutterLimitM
          ? Math.max(ringStressPa, this.materialStrengthsPa.ringYieldPa * 1.01)
          : ringStressPa,
        this.materialStrengthsPa.ringYieldPa);
      return {
        torqueNm, fxN: forceX, fyN: forceY, heatW: qWallW,
        exhaustKgPerS: exhaustMdot, intakeKgPerS: intakeMdot,
        intakeEnthalpyW,
        exhaustEnthalpyW: exhaustMdot > 0 ? exhaustMdot * CP_EXHAUST * cylinder.temperatureK : 0,
        kin,
      };
    }

    _frictionTorqueNm() {
      const meanSpeed = this.cylinders.reduce((sum, c) => sum + 2 * c.strokeM * Math.abs(this.angularVelocityRadPerS) / PI, 0) / this.cylinders.length;
      this.meanPistonSpeedMPerS = meanSpeed;
      const peakPressure = this.cylinders.reduce((max, c) => Math.max(max, c.peakPressurePa), this.ambientPressurePa);
      const f = this.friction;
      const tempFactor = Math.exp(f.viscosityActivationK * (1 / Math.max(250, this.oilTempK) - 1 / f.referenceOilTempK));
      this.frictionMeanEffectivePressurePa = Math.max(0, (f.basePa + f.peakPressureCoefficient * peakPressure +
        f.meanSpeedCoefficientPaPerMps * meanSpeed + f.speedSquaredCoefficientPaPerMps2 * meanSpeed * meanSpeed) * tempFactor);
      const totalDisplacement = this.cylinders.reduce((sum, c) => sum + c.displacementM3, 0);
      return this.frictionMeanEffectivePressurePa * totalDisplacement / (this.cycleRevolutions * TAU);
    }

    _compressorState(exhaustFlowKgPerS, exhaustTempK, compressorFlowKgPerS, dt) {
      const turbo = this.turbo;
      if (!turbo) return { pressurePa: this.ambientPressurePa, temperatureK: this.ambientTemperatureK, flowKgPerS: 0 };
      const map = turbo.compressorMap;
      const speedFraction = clamp(turbo.shaftSpeedRadPerS / turbo.maxSpeedRadPerS, 0, 1.2);
      const requestedPR = 1 + (map.maxPressureRatio - 1) * speedFraction ** 2;
      const compressorFlow = Math.max(0, compressorFlowKgPerS);
      turbo.surge = compressorFlow < map.surgeKgPerS && requestedPR > 1.05;
      const flowFraction = clamp((compressorFlow - map.surgeKgPerS) / Math.max(1e-9, map.chokeKgPerS - map.surgeKgPerS), 0, 1);
      const efficiencyIsland = 1 - 0.55 * (2 * flowFraction - 1) ** 2;
      const etaC = clamp(turbo.compressorEfficiency * efficiencyIsland, 0.15, 0.85);
      const compressorPR = turbo.surge ? 1 : requestedPR;
      const compressorT = this.ambientTemperatureK * (1 + (compressorPR ** ((GAMMA_AIR - 1) / GAMMA_AIR) - 1) / etaC);
      const compressorPowerW = compressorFlow * CP_AIR * (compressorT - this.ambientTemperatureK);
      const turbinePR = Math.max(1, this.exhaustPressurePa / this.ambientPressurePa);
      const wastegateOpen = this.manifoldPressurePa >= turbo.wastegatePressurePa;
      turbo.wastegateOpen = wastegateOpen;
      const bypassFraction = wastegateOpen
        ? turbo.wastegateAreaM2 / (turbo.wastegateAreaM2 + turbo.turbineAreaM2)
        : 0;
      const turbineFraction = 1 - bypassFraction;
      const turbinePowerW = Math.max(0, exhaustFlowKgPerS * turbineFraction * CP_EXHAUST * exhaustTempK *
        turbo.turbineEfficiency * (1 - turbinePR ** (-(GAMMA_EXHAUST - 1) / GAMMA_EXHAUST)));
      const shaftTorque = (turbinePowerW - compressorPowerW) / Math.max(1, turbo.shaftSpeedRadPerS);
      turbo.shaftSpeedRadPerS = clamp(turbo.shaftSpeedRadPerS + shaftTorque / turbo.inertiaKgM2 * dt, 0, turbo.maxSpeedRadPerS);
      const boostPressure = this.ambientPressurePa * compressorPR;
      turbo.compressorPressurePa = Math.max(this.ambientPressurePa, boostPressure);
      turbo.compressorTemperatureK = compressorT;
      turbo.compressorMassFlowKgPerS = compressorFlow;
      return { pressurePa: turbo.compressorPressurePa, temperatureK: compressorT, flowKgPerS: compressorFlow };
    }

    _updatePlenum(dt, compressor, throttle) {
      let sourcePressure = compressor.pressurePa;
      let sourceTemperature = compressor.temperatureK;
      if (this.supercharger && !this.supercharger.bypassOpen) {
        const sc = this.supercharger;
        const desired = Math.min(sc.maxPressurePa, this.ambientPressurePa * sc.pressureRatio);
        sourcePressure = Math.max(sourcePressure, desired);
        sourceTemperature = this.ambientTemperatureK * (1 + ((sourcePressure / this.ambientPressurePa) ** ((GAMMA_AIR - 1) / GAMMA_AIR) - 1) / sc.efficiency);
      }
      const effectiveThrottleArea = this.throttleAreaM2 * clamp(throttle, 0, 1) * this.throttleCoefficient;
      const throttleMdot = compressibleMassFlow(sourcePressure, sourceTemperature, this.manifoldPressurePa,
        effectiveThrottleArea, 0.82, R_AIR, GAMMA_AIR);
      let cylinderIntake = 0, cylinderIntakeEnthalpyW = 0;
      for (const c of this.cylinders) {
        cylinderIntake += c.lastIntakeMdot || 0;
        cylinderIntakeEnthalpyW += c.lastIntakeEnthalpyW || 0;
      }
      const massDelta = (throttleMdot - cylinderIntake) * dt;
      const oldMass = Math.max(1e-8, this.manifoldMassKg);
      const energy = oldMass * CV_AIR * this.manifoldTemperatureK +
        (throttleMdot * CP_AIR * sourceTemperature - cylinderIntakeEnthalpyW) * dt;
      this.manifoldMassKg = Math.max(1e-7, oldMass + massDelta);
      this.manifoldTemperatureK = clamp(energy / (this.manifoldMassKg * CV_AIR), 180, 1200);
      this.manifoldPressurePa = Math.max(1000, this.manifoldMassKg * R_AIR * this.manifoldTemperatureK / this.manifoldVolumeM3);
      this.intakeMassFlowKgPerS = throttleMdot;
      if (this.supercharger && !this.supercharger.bypassOpen && this.angularVelocityRadPerS > 0) {
        const sc = this.supercharger;
        const flow = Math.max(0, throttleMdot);
        this.superchargerDrivePowerW = flow * CP_AIR * this.ambientTemperatureK *
          ((this.manifoldPressurePa / this.ambientPressurePa) ** ((GAMMA_AIR - 1) / GAMMA_AIR) - 1) / sc.efficiency;
      } else this.superchargerDrivePowerW = 0;
      return throttleMdot;
    }

    _captureSubstepState() {
      return {
        cylinders: this.cylinders.map((cylinder) => ({ ...cylinder })),
        brokenPartsLength: this.brokenParts.length,
        knockEventsLength: this.knockEvents.length,
        fields: [
          "crankAngleRad", "angularVelocityRadPerS", "timeS", "totalTorqueNm", "netTorqueNm", "lastCombustionPowerW",
          "exhaustMassFlowKgPerS", "exhaustTemperatureK", "coolantTempK", "oilTempK",
          "wallTemperatureK",
          "manifoldMassKg", "manifoldTemperatureK", "manifoldPressurePa", "intakeMassFlowKgPerS",
          "meanPistonSpeedMPerS", "frictionMeanEffectivePressurePa", "superchargerDrivePowerW",
        ].map((key) => [key, this[key]]),
        vibration: { ...this.blockVibrationVector },
        mountForce: { ...this.mountForceVectorN },
        turbo: this.turbo ? { ...this.turbo } : null,
      };
    }

    _restoreSubstepState(snapshot) {
      snapshot.cylinders.forEach((state, index) => Object.assign(this.cylinders[index], state));
      for (const [key, value] of snapshot.fields) this[key] = value;
      this.brokenParts.length = snapshot.brokenPartsLength;
      this.knockEvents.length = snapshot.knockEventsLength;
      this.blockVibrationVector = snapshot.vibration;
      this.mountForceVectorN = snapshot.mountForce;
      if (this.turbo && snapshot.turbo) Object.assign(this.turbo, snapshot.turbo);
    }

    _substep(dt, throttle, dynoLoadNm) {
      if (++this._solverAttempts > this._maxSolverSubsteps) {
        throw new RangeError("Adaptive solver exceeded maxSubsteps; reduce dt or raise maxSubsteps");
      }
      const snapshot = this._captureSubstepState();
      const omegaStart = this.angularVelocityRadPerS;
      const compressor = this._compressorState(
        this.exhaustMassFlowKgPerS,
        this.exhaustTemperatureK,
        this.intakeMassFlowKgPerS,
        dt,
      );
      let gasTorque = 0;
      let heatToWallW = 0, exhaustEnthalpyW = 0, totalExhaust = 0;
      let forceX = 0, forceY = 0;
      const crankStart = this.crankAngleRad;
      const predictedAlpha = (this.totalTorqueNm + (this.starterEnabled ? this.starterTorqueNm : 0) - dynoLoadNm) / this.totalInertiaKgM2;
      const deltaAngle = Math.max(0, omegaStart * dt + 0.5 * predictedAlpha * dt * dt);
      for (const c of this.cylinders) {
        const result = this._updateCylinder(c, crankStart, deltaAngle, dt, this.manifoldPressurePa, this.exhaustPressurePa);
        c.lastIntakeMdot = result.intakeKgPerS;
        c.lastIntakeEnthalpyW = result.intakeEnthalpyW;
        gasTorque += result.torqueNm;
        heatToWallW += result.heatW;
        totalExhaust += Math.max(0, result.exhaustKgPerS);
        exhaustEnthalpyW += result.exhaustEnthalpyW || 0;
        forceX += result.fxN;
        forceY += result.fyN;
      }
      this.exhaustMassFlowKgPerS = totalExhaust;
      if (totalExhaust > 0) this.exhaustTemperatureK = clamp(exhaustEnthalpyW / (totalExhaust * CP_EXHAUST), 450, 1600);
      const frictionTorque = this._frictionTorqueNm();
      const superchargerTorque = this.superchargerDrivePowerW > 0 ? this.superchargerDrivePowerW / Math.max(1, omegaStart) : 0;
      const engineTorque = gasTorque - frictionTorque - superchargerTorque;
      const netTorque = engineTorque + (this.starterEnabled ? this.starterTorqueNm : 0) - dynoLoadNm;
      const alpha = netTorque / this.totalInertiaKgM2;
      const velocityEnd = Math.max(0, omegaStart + alpha * dt);
      let actualDelta = omegaStart * dt + 0.5 * alpha * dt * dt;
      if (alpha < 0 && velocityEnd === 0) actualDelta = omegaStart * omegaStart / (-2 * alpha);
      actualDelta = Math.max(0, actualDelta);
      if (actualDelta > PI / 180 * (1 + 1e-10) ||
          Math.abs(actualDelta - deltaAngle) > PI / 18000) {
        this._restoreSubstepState(snapshot);
        if (dt <= 2e-8) throw new RangeError("Adaptive solver cannot satisfy the one-degree crank-angle limit");
        const firstHalf = this._substep(dt / 2, throttle, dynoLoadNm);
        const secondHalf = this._substep(dt / 2, throttle, dynoLoadNm);
        return firstHalf + secondHalf;
      }
      this.angularVelocityRadPerS = velocityEnd;
      this.maxObservedSubstepAngleRad = Math.max(this.maxObservedSubstepAngleRad, actualDelta);
      this.crankAngleRad += actualDelta;
      this.timeS += dt;
      this.totalTorqueNm = engineTorque;
      this.netTorqueNm = netTorque;
      this.lastCombustionPowerW = Math.max(0, gasTorque * this.angularVelocityRadPerS);
      this.mountForceVectorN = { x: -forceX, y: -forceY };
      this.blockVibrationVector = { x: -forceX / this.blockMassKg, y: -forceY / this.blockMassKg };
      const ambientHeatCoolant = this.coolantCoolingWPerK * (this.coolantTempK - this.ambientTemperatureK);
      const ambientHeatOil = this.oilCoolingWPerK * (this.oilTempK - this.ambientTemperatureK);
      const wallCoolantW = this.wallCoolantConductanceWPerK * (this.wallTemperatureK - this.coolantTempK);
      this.wallTemperatureK = clamp(this.wallTemperatureK + (heatToWallW - wallCoolantW) * dt / this.wallHeatCapacityJPerK, this.ambientTemperatureK, 1500);
      this.coolantTempK = clamp(this.coolantTempK + (wallCoolantW - ambientHeatCoolant) * dt / this.coolantHeatCapacityJPerK, this.ambientTemperatureK, 500);
      this.oilTempK = clamp(this.oilTempK + (frictionTorque * Math.abs(this.angularVelocityRadPerS) * 0.35 - ambientHeatOil) * dt / this.oilHeatCapacityJPerK, this.ambientTemperatureK, 500);
      this._updatePlenum(dt, compressor, throttle);
      this.lastSubstepCount++;
      return dt;
    }

    step(dt, controls) {
      positive(dt, "dt");
      const c = controls || {};
      const throttle = clamp(c.throttle === undefined ? this.throttle : finite(c.throttle, "controls.throttle"), 0, 1);
      this.throttle = throttle;
      const load = positive(c.dynamometerLoadNm === undefined ? this.dynamometerLoadNm : c.dynamometerLoadNm, "controls.dynamometerLoadNm", true);
      const maxSubsteps = c.maxSubsteps === undefined ? 250000 : c.maxSubsteps;
      if (!Number.isInteger(maxSubsteps) || maxSubsteps < 1) throw new RangeError("maxSubsteps must be a positive integer");
      this.lastSubstepCount = 0;
      this.maxObservedSubstepAngleRad = 0;
      this._solverAttempts = 0;
      this._maxSolverSubsteps = maxSubsteps;
      let remaining = dt;
      let guard = 0;
      while (remaining > 0) {
        if (++guard > maxSubsteps) throw new RangeError("Adaptive solver exceeded maxSubsteps; reduce dt or raise maxSubsteps");
        const omega = this.angularVelocityRadPerS;
        const accelerationEstimate = Math.abs(this.totalTorqueNm +
          (this.starterEnabled ? this.starterTorqueNm : 0) - load) / this.totalInertiaKgM2;
        const angularBudget = PI / 180;
        const safeAcceleration = Math.max(1e-9, accelerationEstimate);
        const root = (-omega + Math.sqrt(omega * omega + 2 * safeAcceleration * angularBudget)) / safeAcceleration;
        const h = omega > 1e-6 ? root : Math.min(0.001, root);
        const safeH = Math.max(Number.MIN_VALUE, Math.min(remaining, h));
        const consumed = this._substep(safeH, throttle, load);
        remaining = Math.max(0, remaining - consumed);
      }
      return this.getTelemetry();
    }

    start() {
      this.starterEnabled = true;
      return this;
    }

    stop() {
      this.starterEnabled = false;
      return this;
    }

    setDynamometerLoad(torqueNm) {
      this.dynamometerLoadNm = positive(torqueNm, "dynamometerLoadNm", true);
      return this;
    }

    reset() {
      this.crankAngleRad = finite(this.config.initialCrankAngleRad === undefined ? 0 : this.config.initialCrankAngleRad, "initialCrankAngleRad");
      this.angularVelocityRadPerS = positive(this.config.initialRpm === undefined ? 0 : this.config.initialRpm, "initialRpm", true) * TAU / 60;
      this.timeS = 0;
      this.starterEnabled = Boolean(this.config.starterEnabled);
      this.brokenParts.length = 0;
      this.knockEvents.length = 0;
      this.manifoldTemperatureK = this.ambientTemperatureK;
      this.manifoldPressurePa = this.ambientPressurePa;
      this.manifoldMassKg = this.manifoldPressurePa * this.manifoldVolumeM3 / (R_AIR * this.manifoldTemperatureK);
      this.coolantTempK = positive(this.config.coolantTempK === undefined ? 363.15 : this.config.coolantTempK, "coolantTempK");
      this.oilTempK = positive(this.config.oilTempK === undefined ? 373.15 : this.config.oilTempK, "oilTempK");
      this.wallTemperatureK = positive(this.config.wallTemperatureK === undefined ? 390 : this.config.wallTemperatureK, "wallTemperatureK");
      this.totalTorqueNm = 0;
      this.netTorqueNm = 0;
      this.throttle = 0;
      this.lastCombustionPowerW = 0;
      this.exhaustMassFlowKgPerS = 0;
      this.exhaustTemperatureK = positive(this.config.exhaustTemperatureK === undefined ? 750 : this.config.exhaustTemperatureK, "exhaustTemperatureK");
      this.intakeMassFlowKgPerS = 0;
      this.superchargerDrivePowerW = 0;
      this.dynamometerLoadNm = positive(
        this.config.dynamometerLoadNm === undefined ? 0 : this.config.dynamometerLoadNm,
        "dynamometerLoadNm",
        true,
      );
      this.blockVibrationVector = { x: 0, y: 0 };
      this.mountForceVectorN = { x: 0, y: 0 };
      this.meanPistonSpeedMPerS = 0;
      this.frictionMeanEffectivePressurePa = 0;
      this.lastSubstepCount = 0;
      this.maxObservedSubstepAngleRad = 0;
      if (this.turbo) {
        this.turbo.shaftSpeedRadPerS = positive(this.config.turbo.initialSpeedRadPerS ?? 0, "turbo.initialSpeedRadPerS", true);
        this.turbo.surge = false;
        this.turbo.wastegateOpen = false;
        this.turbo.compressorPressurePa = this.ambientPressurePa;
        this.turbo.compressorTemperatureK = this.ambientTemperatureK;
        this.turbo.compressorMassFlowKgPerS = 0;
      }
      for (const cylinder of this.cylinders) {
        cylinder.failed = false;
        cylinder.airMassKg = 0;
        cylinder.fuelMassKg = 0;
        cylinder.residualMassKg = 0;
        cylinder.cycleFuelKg = 0;
        cylinder.previousWiebe = 0;
        cylinder.burnedFuelKg = 0;
        cylinder.combustionIntensity = 0;
        cylinder.exhaustPulseKgPerS = 0;
        cylinder.lastIntakeMdot = 0;
        cylinder.lastIntakeEnthalpyW = 0;
        cylinder.knocking = false;
        cylinder.lastRodForceN = 0;
        cylinder.rodStressPa = 0;
        cylinder.wristPinStressPa = 0;
        cylinder.pistonStressPa = 0;
        cylinder.ringStressPa = 0;
        cylinder.ringFlutterDisplacementM = 0;
        cylinder.ringFlutterVelocityMPerS = 0;
        cylinder.peakPressurePa = this.ambientPressurePa;
        this._initializeCylinder(cylinder);
      }
      return this.getTelemetry();
    }

    getTelemetry() {
      const cycleRad = this.cycleAngleRad;
      const cylinders = this.cylinders.map((c) => {
        const kin = this.kinematics(c.index, this.crankAngleRad);
        const bankSin = Math.sin(c.bankAngleRad), bankCos = Math.cos(c.bankAngleRad);
        const pistonOffset = kin.wristPinDistanceM;
        const localPinX = kin.crankPinX, localPinY = kin.crankPinY;
        return {
          index: c.index,
          name: c.name,
          bankAngleRad: c.bankAngleRad,
          bankVector: { x: -bankSin, y: bankCos, z: 0 },
          pistonPositionM: { x: -bankSin * pistonOffset, y: bankCos * pistonOffset, z: 0 },
          pistonOffsetFromCrankM: pistonOffset,
          pistonDistanceFromCrankM: kin.wristPinDistanceM,
          crankPinPositionM: {
            x: bankCos * localPinX - bankSin * localPinY,
            y: bankSin * localPinX + bankCos * localPinY,
            z: 0,
          },
          conRodAngleRad: kin.conRodAngleRad,
          conRodRotationRad: c.bankAngleRad + kin.conRodAngleRad,
          intakeValveLiftM: c.intakeValveLiftM || 0,
          exhaustValveLiftM: c.exhaustValveLiftM || 0,
          cylinderPressurePa: c.failed ? this.manifoldPressurePa : c.pressurePa,
          cylinderTempK: c.temperatureK,
          combustionIntensity: c.failed ? 0 : c.combustionIntensity,
          trappedAirMassKg: c.airMassKg,
          residualGasMassKg: c.residualMassKg,
          residualGasFraction: (c.airMassKg + c.residualMassKg) > 0
            ? c.residualMassKg / (c.airMassKg + c.residualMassKg)
            : 0,
          fuelMassKg: c.fuelMassKg,
          fuelBurnedMassKg: c.burnedFuelKg,
          ringFlutterDisplacementM: c.ringFlutterDisplacementM,
          rodStressPa: c.rodStressPa,
          wristPinStressPa: c.wristPinStressPa,
          pistonStressPa: c.pistonStressPa,
          ringStressPa: c.ringStressPa,
          exhaustPulseMassFlow: c.failed ? 0 : c.exhaustPulseKgPerS,
          cylinderVolumeM3: c.volumeM3,
          localCrankAngleRad: modulo(this.crankAngleRad - c.crankPhaseRad, cycleRad),
          failed: c.failed,
        };
      });
      return {
        timeS: this.timeS,
        crankAngleRad: this.crankAngleRad,
        crankshaftAxis: "z",
        crankshaftRotationRad: -this.crankAngleRad,
        bankAngles: Array.from(this.bankAngles),
        rpm: this.rpm,
        totalTorqueNm: this.totalTorqueNm,
        netTorqueNm: this.netTorqueNm,
        horsepower: this.horsepower,
        manifoldPressurePa: this.manifoldPressurePa,
        boostPsi: Math.max(0, (this.manifoldPressurePa - this.ambientPressurePa) / 6894.757293168),
        oilTempK: this.oilTempK,
        coolantTempK: this.coolantTempK,
        wallTemperatureK: this.wallTemperatureK,
        blockVibrationVector: { ...this.blockVibrationVector },
        brokenParts: this.brokenParts.map((part) => ({ ...part })),
        cylinders,
        knockEvents: this.knockEvents.map((event) => ({ ...event })),
        exhaustMassFlowKgPerS: this.exhaustMassFlowKgPerS,
        intakeMassFlowKgPerS: this.intakeMassFlowKgPerS,
        manifoldTemperatureK: this.manifoldTemperatureK,
        exhaustTemperatureK: this.exhaustTemperatureK,
        meanPistonSpeedMPerS: this.meanPistonSpeedMPerS,
        frictionMeanEffectivePressurePa: this.frictionMeanEffectivePressurePa,
        mountForceVectorN: { ...this.mountForceVectorN },
        substepCount: this.lastSubstepCount,
        maxSubstepAngleRad: this.maxObservedSubstepAngleRad,
        turbo: this.turbo ? { shaftSpeedRadPerS: this.turbo.shaftSpeedRadPerS, surge: this.turbo.surge, wastegateOpen: this.turbo.wastegateOpen } : null,
      };
    }
  }

  EnginePhysics.constants = Object.freeze({
    PI, TAU, DEG, R_AIR, CP_AIR, CV_AIR, GAMMA_AIR, ATM,
    maxCrankAngleStepRad: PI / 180,
  });
  EnginePhysics.compressibleMassFlow = compressibleMassFlow;
  EnginePhysics.signedOrificeFlow = signedOrificeFlow;
  EnginePhysics.valveLiftAt = valveLiftAt;
  EnginePhysics.wiebeFraction = wiebeFraction;
  return EnginePhysics;
});
