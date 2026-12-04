(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.EngineForgePhysicsRuntime = api;
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  "use strict";

  const PI = Math.PI;
  const TAU = 2 * PI;
  const DEG = PI / 180;
  const PSI_TO_PA = 6894.757293168;
  const ATM = 101325;
  const FIXED_STEP_S = 1 / 240;
  const MAX_FRAME_STEPS = 12;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function materialYield(C, id, fallbackPa) {
    const material = C.byId(C.MATERIALS, id);
    return material && Number.isFinite(material.yield) && material.yield > 0
      ? material.yield * 1e6
      : fallbackPa;
  }

  function createEnginePhysicsConfig(spec, E, C, initial = {}) {
    const geometry = E.geometry(spec);
    if (geometry.ev || geometry.rotary || geometry.opposed || geometry.strokes !== 4) return null;
    if (!["I", "V", "F", "B"].includes(spec.layout) || geometry.n < 1 || geometry.n > 16) return null;

    const count = geometry.n;
    const layout = spec.layout === "V" ? "V" : ["F", "B"].includes(spec.layout) ? "F" : "I";
    if (layout === "V" && ![6, 8, 10, 12].includes(count)) return null;
    if (layout === "F" && ![4, 6].includes(count)) return null;
    if (layout === "I" && count > 12) return null;

    const boreM = Math.max(0.001, Number(spec.bore) / 1000);
    const strokeM = Math.max(0.001, Number(spec.stroke) / 1000);
    const requestedRodM = Math.max(0.001, Number(spec.rod) / 1000);
    const conRodLengthM = Math.max(requestedRodM, strokeM * 0.51 + 0.00001);
    const compressionRatio = clamp(Number(spec.cr) || 10, 1.1, 30);
    const cycleRevolutions = (geometry.strokes || 4) / 2;
    const cycleAngleRad = TAU * cycleRevolutions;
    const fireOrder = E.firingOrder(spec, geometry).map((cylinder) => cylinder - 1);
    const firingRank = new Int16Array(count);
    fireOrder.forEach((cylinder, rank) => { firingRank[cylinder] = rank; });
    const bankAngle = (Number(spec.bankAngle) || 90) * DEG;
    const cylinderConfigs = Array.from({ length: count }, (_, index) => {
      const bankIndex = layout === "I" ? 0 : index % 2;
      const bankAngleRad = layout === "V"
        ? (bankIndex === 0 ? -1 : 1) * bankAngle / 2
        : layout === "F"
          ? (bankIndex === 0 ? -1 : 1) * PI / 2
          : 0;
      const firingPhaseRad = firingRank[index] * cycleAngleRad / count;
      return {
        bankIndex,
        bankAngleRad,
        bankOffsetRad: bankAngleRad,
        crankPhaseRad: firingPhaseRad - bankAngleRad,
      };
    });
    const fuel = C.fuelOf(spec);
    const aspiration = C.byId(C.ASPIRATION, spec.aspiration);
    const boostPressurePa = ATM + Math.max(0, Number(spec.boost) || 0) * PSI_TO_PA;
    const lsaRad = (Number(spec.lsa) || 110) * DEG;
    const durationRad = Math.max(1, Number(spec.camDur) || 220) * DEG;
    const liftM = Math.max(0, Number(spec.camLift) || 9) / 1000;
    const valveCount = Math.max(1, Math.floor((Number(spec.valves) || 2) / 2));
    const intakeCenter = cycleAngleRad / 2 + lsaRad;
    const exhaustCenter = cycleAngleRad / 2 - lsaRad;
    const valve = (center, diameterMm) => ({
      openAngleRad: center - durationRad / 2,
      closeAngleRad: center + durationRad / 2,
      maxLiftM: liftM,
      valveDiameterM: Math.max(0.001, Number(diameterMm) || 30) / 1000,
      valveCount,
    });
    const displacementM3 = (PI / 4) * boreM * boreM * strokeM * count;
    const config = {
      layout: `${layout}${count}`,
      cylinderCount: count,
      boreM,
      strokeM,
      conRodLengthM,
      compressionRatio,
      bankAngleRad: clamp(Number(spec.bankAngle) || 90, 1, 180) * DEG,
      firingOrder: fireOrder,
      cylinders: cylinderConfigs,
      cycleRevolutions,
      initialCrankAngleRad: initial.crankAngleRad ?? 0,
      crankInertiaKgM2: Math.max(0.015, displacementM3 * 55),
      flywheelInertiaKgM2: Math.max(0.025, displacementM3 * 45),
      manifoldVolumeM3: Math.max(0.001, displacementM3 * 0.8),
      throttleAreaM2: Math.max(0.0008, displacementM3 * 1.6),
      airFuelRatio: Math.max(5, (Number(fuel.stoich) || 14.7) * (Number(spec.lambda) || 0.9)),
      fuelLowerHeatingValueJPerKg: Math.max(1e6, (Number(fuel.lhv) || 44) * 1e6),
      fuelOctane: Math.max(1, Number(fuel.on) || 95),
      ignitionAdvanceRad: clamp(Number(initial.ignitionAdvanceRad ?? 20), 0, 60) * DEG,
      combustionDurationRad: Math.max(12, Math.min(120, Number(spec.camDur) || 45)) * DEG,
      volumetricEfficiency: clamp(0.88 + ((Number(spec.camDur) || 220) - 220) / 1000, 0.55, 1.15),
      starterTorqueNm: Math.max(80, displacementM3 * 100000),
      coolantTempK: initial.coolantTempK || 298.15,
      oilTempK: initial.oilTempK || 298.15,
      initialRpm: initial.rpm || 0,
      materialStrengthsPa: {
        conRodYieldPa: materialYield(C, spec.rodMat, 8e8),
        wristPinYieldPa: materialYield(C, spec.pinMat, 7e8),
        pistonYieldPa: materialYield(C, spec.pistonMat, 3e8),
        ringYieldPa: materialYield(C, spec.ringMat || spec.pistonMat, 6e8),
      },
      intakeValve: valve(intakeCenter, spec.ivd),
      exhaustValve: valve(exhaustCenter, spec.evd),
    };

    if (aspiration.kind === "turbo") {
      config.turbo = {
        wastegatePressurePa: boostPressurePa,
        compressorMap: { surgeKgPerS: 0.008, chokeKgPerS: Math.max(0.08, displacementM3 * 90), maxPressureRatio: Math.max(2, boostPressurePa / ATM + 0.5) },
      };
    } else if (["pd", "dyn", "wave", "elec"].includes(aspiration.kind)) {
      config.supercharger = {
        pressureRatio: Math.max(1, boostPressurePa / ATM),
        maxPressurePa: Math.max(ATM, boostPressurePa),
        bypassOpen: boostPressurePa <= ATM,
      };
    }

    return config;
  }

  class EnginePhysicsBenchSim {
    constructor(spec, dependencies) {
      this.EnginePhysics = dependencies.EnginePhysics;
      this.E = dependencies.E;
      this.C = dependencies.C;
      this._accumulator = 0;
      this._renderTelemetry = null;
      this._previousTelemetry = null;
      this._ignitionAdvanceDeg = 20;
      this.throttle = 0;
      this.load = 0;
      this.holdRpm = 0;
      this.idleI = 0;
      this.holdI = 0;
      this._effectiveThrottle = 0;
      this.running = false;
      this.cranking = 0;
      this.events = [];
      this.failed = null;
      this.damage = {};
      this.warned = {};
      this.time = 0;
      this.revPeak = 0;
      this.lastFire = 0;
      this.fireCount = 0;
      this.limiterCut = false;
      this.soc = 1;
      this.setSpec(spec);
      this.reset();
    }

    setSpec(spec) {
      const current = this.physics ? this.physics.getTelemetry() : null;
      const preserve = Boolean(current);
      this.spec = spec;
      this.g = this.E.geometry(spec);
      this.idle = this.E.idleRpm(spec, this.g);
      this.firingOrder = this.E.firingOrder(spec, this.g);
      const baseTiming = Number(spec.timing) || 20;
      this._ignitionAdvanceDeg = clamp(
        preserve ? this._ignitionAdvanceDeg : baseTiming + (Number(spec.timingTrim) || 0),
        0,
        60,
      );
      const config = createEnginePhysicsConfig(spec, this.E, this.C, {
        crankAngleRad: preserve ? current.crankAngleRad : 0,
        rpm: preserve ? current.rpm : 0,
        coolantTempK: preserve ? current.coolantTempK : 298.15,
        oilTempK: preserve ? current.oilTempK : 298.15,
        ignitionAdvanceRad: this._ignitionAdvanceDeg,
      });
      if (!config) throw new RangeError("The first-principles solver supports four-stroke inline, V, and flat engines only.");
      this.physics = new this.EnginePhysics(config);
      this.refTorque = Math.max(20, 1.5e6 * (PI / 4) * config.boreM ** 2 * config.strokeM * config.cylinderCount / (4 * PI));
      this.refPower = 0;
      this._previousTelemetry = this.physics.getTelemetry();
      this._telemetry = this._previousTelemetry;
      this._accumulator = 0;
      this.op = null;
      if (preserve) this._sync();
    }

    reset() {
      this.physics.reset();
      this._accumulator = 0;
      this.running = false;
      this.cranking = 0;
      this.throttle = 0;
      this.load = 0;
      this.holdRpm = 0;
      this.idleI = 0;
      this.holdI = 0;
      this._effectiveThrottle = 0;
      this.damage = {};
      this.failed = null;
      this.events = [];
      this.time = 0;
      this.op = null;
      this.warned = {};
      this.revPeak = 0;
      this.lastFire = 0;
      this.fireCount = 0;
      this._previousTelemetry = this.physics.getTelemetry();
      this._telemetry = this._previousTelemetry;
      return this;
    }

    rebuild() {
      this.reset();
      this.log("info", "Fresh engine on the stand.");
    }

    log(kind, text) {
      this.events.unshift({ t: this.time, kind, text });
      if (this.events.length > 60) this.events.pop();
    }

    start() {
      if (this.failed) {
        this.log("warn", "Engine is destroyed — rebuild it before starting.");
        return;
      }
      if (this.running || this.cranking > 0) return;
      this.cranking = 1.2;
      this.physics.start();
      this.log("info", "Cranking…");
    }

    stop() {
      this.running = false;
      this.cranking = 0;
      this.physics.stop();
      this.log("info", "Ignition off.");
    }

    setLiveParameters({ throttle, boostPsi, ignitionAdvanceDeg, dynamometerLoadNm, starterEnabled } = {}) {
      if (throttle !== undefined) this.throttle = clamp(Number(throttle) || 0, 0, 1);
      let boostPressurePa;
      if (boostPsi !== undefined) {
        boostPressurePa = ATM + Math.max(0, Number(boostPsi) || 0) * PSI_TO_PA;
      }
      if (ignitionAdvanceDeg !== undefined) {
        this._ignitionAdvanceDeg = clamp(Number(ignitionAdvanceDeg) || 0, 0, 60);
      }
      const live = {
        throttle: this.throttle,
        ignitionAdvanceRad: this._ignitionAdvanceDeg * DEG,
        starterEnabled: starterEnabled === undefined ? this.cranking > 0 : Boolean(starterEnabled),
      };
      if (dynamometerLoadNm !== undefined) live.dynamometerLoadNm = Math.max(0, Number(dynamometerLoadNm) || 0);
      if (boostPressurePa !== undefined) live.boostPressurePa = boostPressurePa;
      this.physics.setLiveParameters(live);
    }

    step(dt) {
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError("dt must be a nonnegative finite number");
      this._accumulator += Math.min(dt, 0.05);
      let steps = 0;
      while (this._accumulator >= FIXED_STEP_S && steps < MAX_FRAME_STEPS) {
        this._fixedStep(FIXED_STEP_S);
        this._accumulator -= FIXED_STEP_S;
        steps++;
      }
      this.time = this._telemetry.timeS;
      this.revPeak = Math.max(this.revPeak, this.rpm);
      return this._telemetry;
    }

    _fixedStep(dt) {
      const rpm = this.physics.rpm;
      let effectiveThrottle = this.throttle;
      if (this.running) {
        const target = this.idle * (this.tCoolant < 330 ? 1.2 : 1);
        const error = (target - rpm) / Math.max(1, target);
        this.idleI = clamp(this.idleI + error * dt * 0.8, 0, 0.2);
        effectiveThrottle = Math.max(effectiveThrottle, clamp(0.045 + error * 0.45 + this.idleI, 0, 0.3));
        if (this.holdRpm > 0) {
          const holdError = (this.holdRpm - rpm) / Math.max(100, this.holdRpm);
          this.holdI = clamp(this.holdI + holdError * dt * 0.5, 0, 0.5);
          effectiveThrottle = Math.max(effectiveThrottle, clamp(this.throttle + holdError * 0.8 + this.holdI, 0, 1));
        }
      } else if (this.cranking > 0) {
        effectiveThrottle = Math.max(effectiveThrottle, 0.12);
      }
      if (rpm >= this.spec.revLimit) this.limiterCut = true;
      if (rpm < this.spec.revLimit - 150) this.limiterCut = false;
      if (this.limiterCut && this.running) effectiveThrottle = 0;
      this._effectiveThrottle = effectiveThrottle;

      const loadNm = this.load * this.refTorque * 1.5;
      this.physics.setLiveParameters({
        throttle: effectiveThrottle,
        dynamometerLoadNm: loadNm,
        ignitionAdvanceRad: this._ignitionAdvanceDeg * DEG,
        starterEnabled: this.cranking > 0,
      });
      this._previousTelemetry = this._telemetry;
      this._telemetry = this.physics.step(dt, {
        throttle: effectiveThrottle,
        dynamometerLoadNm: loadNm,
      });
      this._sync();

      if (this.cranking > 0) {
        this.cranking = Math.max(0, this.cranking - dt);
        if (this.rpm >= Math.max(500, this.idle * 0.65) && this.time > 0.25) {
          this.cranking = 0;
          this.running = true;
          this.physics.stop();
          this.log("ok", "Fired up.");
        } else if (this.cranking === 0) {
          this.physics.stop();
          this.log("warn", "Did not catch — try again.");
        }
      }
      if (this.running && this.rpm < 180) {
        this.running = false;
        this.log("warn", "Stalled.");
      }
      if (this._telemetry.brokenParts.length && !this.failed) {
        const part = this._telemetry.brokenParts[0];
        const names = { connectingRod: "Connecting rod", wristPin: "Wrist pin", piston: "Piston", ringFlutter: "Piston ring" };
        const key = { connectingRod: "rod", wristPin: "pin", piston: "piston", ringFlutter: "ring" }[part.part] || part.part;
        this.failed = {
          key,
          cylinderIndex: part.cylinderIndex,
          rpm: Math.round(this.rpm),
          time: this.time,
          name: names[part.part] || part.part,
          fail: `${names[part.part] || part.part} yielded in cylinder ${part.cylinderIndex + 1}.`,
          op: this.op,
        };
        this.damage[key] = 100;
        this.running = false;
        this.cranking = 0;
        this.physics.stop();
        this.log("fail", `${this.failed.name.toUpperCase()} FAILED at ${Math.round(this.rpm)} rpm.`);
      }
    }

    _sync() {
      const telemetry = this._telemetry;
      if (!telemetry) return;
      this.time = telemetry.timeS;
      const cylinders = telemetry.cylinders;
      const peakPressurePa = cylinders.reduce((peak, cylinder) => Math.max(peak, cylinder.cylinderPressurePa), ATM);
      const knock = this.physics.cylinders.some((cylinder) => cylinder.knocking);
      const loadMap = this._stressLoads();
      this.op = {
        torque: telemetry.totalTorqueNm,
        powerHp: telemetry.horsepower,
        boost_psi: telemetry.boostPsi,
        map_kpa: telemetry.manifoldPressurePa / 1000,
        egt_c: telemetry.exhaustTemperatureK - 273.15,
        lambda: this.spec.lambda || 0.9,
        timing: this._ignitionAdvanceDeg,
        retarded: 0,
        ki: knock ? 1 : 0,
        knocking: knock,
        pmax: peakPressurePa / 1e5,
        throttle: this._effectiveThrottle,
        loads: loadMap,
        fmep: telemetry.frictionMeanEffectivePressurePa,
        floatRpm: this.spec.revLimit,
        turbo: telemetry.turbo
          ? { turbo_rpm_frac: clamp(telemetry.turbo.shaftSpeedRadPerS / 22000, 0, 1) }
          : null,
      };
      this.tCoolant = telemetry.coolantTempK;
      this.tOil = telemetry.oilTempK;
    }

    _stressLoads() {
      const yields = this.physics.materialStrengthsPa;
      const max = { rod: 0, pin: 0, piston: 0, ring: 0 };
      for (const cylinder of this.physics.cylinders) {
        max.rod = Math.max(max.rod, cylinder.rodStressPa || 0);
        max.pin = Math.max(max.pin, cylinder.wristPinStressPa || 0);
        max.piston = Math.max(max.piston, cylinder.pistonStressPa || 0);
        max.ring = Math.max(max.ring, cylinder.ringStressPa || 0);
      }
      const out = {};
      for (const [key, value] of Object.entries(max)) {
        const yieldPa = yields[({ rod: "conRodYieldPa", pin: "wristPinYieldPa", piston: "pistonYieldPa", ring: "ringYieldPa" })[key]];
        out[key] = { ratio: value / yieldPa, value: value / 1e6, limit: yieldPa / 1e6, unit: "MPa" };
      }
      return out;
    }

    health() {
      return Object.entries(this._stressLoads()).map(([key, load]) => ({
        key,
        name: ({ rod: "Connecting rods", pin: "Wrist pins", piston: "Pistons", ring: "Piston rings" })[key],
        damage: this.damage[key] || 0,
        ratio: load.ratio,
        load,
      }));
    }

    get rpm() { return this.physics ? this.physics.rpm : 0; }
    get crank() { return this._telemetry ? this._telemetry.crankAngleRad : 0; }
    get tCoolant() { return this._telemetry ? this._telemetry.coolantTempK : 298.15; }
    set tCoolant(value) {
      if (!this.physics) return;
      this.physics.coolantTempK = Number(value);
      if (this._telemetry) this._telemetry.coolantTempK = Number(value);
      if (this._previousTelemetry) this._previousTelemetry.coolantTempK = Number(value);
    }
    get tOil() { return this._telemetry ? this._telemetry.oilTempK : 298.15; }
    set tOil(value) {
      if (!this.physics) return;
      this.physics.oilTempK = Number(value);
      if (this._telemetry) this._telemetry.oilTempK = Number(value);
      if (this._previousTelemetry) this._previousTelemetry.oilTempK = Number(value);
    }

    getRenderTelemetry() {
      const current = this._telemetry;
      const previous = this._previousTelemetry || current;
      if (!current) return null;
      const alpha = clamp(this._accumulator / FIXED_STEP_S, 0, 1);
      if (!this._renderTelemetry || this._renderTelemetry.cylinders.length !== current.cylinders.length) {
        this._renderTelemetry = {
          ...current,
          blockVibrationVector: { ...current.blockVibrationVector },
          cylinders: current.cylinders.map((cylinder) => ({
            ...cylinder,
            pistonPositionM: { ...cylinder.pistonPositionM },
            crankPinPositionM: { ...cylinder.crankPinPositionM },
          })),
        };
      }
      const out = this._renderTelemetry;
      out.crankAngleRad = previous.crankAngleRad + (current.crankAngleRad - previous.crankAngleRad) * alpha;
      out.crankshaftRotationRad = -out.crankAngleRad;
      out.rpm = previous.rpm + (current.rpm - previous.rpm) * alpha;
      out.totalTorqueNm = previous.totalTorqueNm + (current.totalTorqueNm - previous.totalTorqueNm) * alpha;
      out.horsepower = previous.horsepower + (current.horsepower - previous.horsepower) * alpha;
      out.blockVibrationVector.x = previous.blockVibrationVector.x + (current.blockVibrationVector.x - previous.blockVibrationVector.x) * alpha;
      out.blockVibrationVector.y = previous.blockVibrationVector.y + (current.blockVibrationVector.y - previous.blockVibrationVector.y) * alpha;
      for (let i = 0; i < current.cylinders.length; i++) {
        const src = current.cylinders[i], prev = previous.cylinders[i], dst = out.cylinders[i];
        const cylinder = this.physics.cylinders[i];
        const theta = out.crankAngleRad - cylinder.crankPhaseRad - cylinder.bankOffset;
        const radius = cylinder.crankRadiusM, rod = cylinder.rodM;
        const sin = Math.sin(theta), cos = Math.cos(theta);
        const root = Math.sqrt(Math.max(Number.EPSILON, rod * rod - (radius * sin) ** 2));
        const pistonDistance = radius * cos + root;
        const beta = Math.asin(clamp((radius / rod) * sin, -1, 1));
        const bankSin = Math.sin(src.bankAngleRad), bankCos = Math.cos(src.bankAngleRad);
        const crankPinX = radius * sin, crankPinY = radius * cos;
        dst.localCrankAngleRad = theta;
        dst.pistonDistanceFromCrankM = pistonDistance;
        dst.pistonOffsetFromCrankM = pistonDistance;
        dst.conRodAngleRad = beta;
        dst.conRodRotationRad = src.bankAngleRad + beta;
        dst.pistonPositionM.x = -bankSin * pistonDistance;
        dst.pistonPositionM.y = bankCos * pistonDistance;
        dst.crankPinPositionM.x = bankCos * crankPinX - bankSin * crankPinY;
        dst.crankPinPositionM.y = bankSin * crankPinX + bankCos * crankPinY;
        dst.intakeValveLiftM = prev.intakeValveLiftM + (src.intakeValveLiftM - prev.intakeValveLiftM) * alpha;
        dst.exhaustValveLiftM = prev.exhaustValveLiftM + (src.exhaustValveLiftM - prev.exhaustValveLiftM) * alpha;
        dst.cylinderPressurePa = prev.cylinderPressurePa + (src.cylinderPressurePa - prev.cylinderPressurePa) * alpha;
        dst.cylinderTempK = prev.cylinderTempK + (src.cylinderTempK - prev.cylinderTempK) * alpha;
        dst.combustionIntensity = prev.combustionIntensity + (src.combustionIntensity - prev.combustionIntensity) * alpha;
        dst.exhaustPulseMassFlow = prev.exhaustPulseMassFlow + (src.exhaustPulseMassFlow - prev.exhaustPulseMassFlow) * alpha;
      }
      return out;
    }
  }

  function createBenchSim(spec, dependencies) {
    const make = (nextSpec) => createEnginePhysicsConfig(nextSpec, dependencies.E, dependencies.C)
      ? new EnginePhysicsBenchSim(nextSpec, dependencies)
      : new dependencies.LegacyBenchSim(nextSpec);
    let delegate = make(spec);
    let proxy;
    proxy = new Proxy({}, {
      get(_target, key) {
        if (key === "setSpec") {
          return (nextSpec) => {
            const supported = Boolean(createEnginePhysicsConfig(nextSpec, dependencies.E, dependencies.C));
            if (supported && delegate instanceof EnginePhysicsBenchSim) delegate.setSpec(nextSpec);
            else if (!supported && !(delegate instanceof EnginePhysicsBenchSim)) delegate.setSpec(nextSpec);
            else delegate = make(nextSpec);
            return proxy;
          };
        }
        const value = delegate[key];
        return typeof value === "function" ? value.bind(delegate) : value;
      },
      set(_target, key, value) {
        delegate[key] = value;
        return true;
      },
      has(_target, key) { return key in delegate; },
    });
    return proxy;
  }

  return { createEnginePhysicsConfig, EnginePhysicsBenchSim, createBenchSim, FIXED_STEP_S };
});
