(function (G) {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function cycleDegrees(strokes) {
    if (!Number.isInteger(strokes) || strokes < 2 || strokes > 12) {
      throw new RangeError("Engine cycle must have 2-12 integer strokes");
    }
    return strokes * 180;
  }

  function createFiringModel(intervals, cycleDeg) {
    if (!Array.isArray(intervals) || !Number.isFinite(cycleDeg) || cycleDeg <= 0) {
      throw new TypeError("Firing intervals and a positive cycle angle are required");
    }
    if (intervals.some((v) => !Number.isFinite(v) || v <= 0)) {
      throw new RangeError("Firing intervals must be finite and positive");
    }
    const total = intervals.reduce((sum, v) => sum + v, 0);
    if (intervals.length && Math.abs(total - cycleDeg) > Math.max(1e-6, cycleDeg * 1e-6)) {
      throw new RangeError("Firing intervals must span exactly one engine cycle");
    }
    const events = [];
    let angle = 0;
    for (let i = 0; i < intervals.length; i++) {
      events.push(angle);
      angle += intervals[i];
    }
    return Object.freeze({ cycleDeg, events: Object.freeze(events) });
  }

  function createPulseProfile(model, burnDeg) {
    if (!model || !Number.isFinite(model.cycleDeg) || model.cycleDeg <= 0 || !Array.isArray(model.events)) {
      throw new TypeError("A valid firing model is required");
    }
    if (!Number.isFinite(burnDeg) || burnDeg <= 0) {
      throw new RangeError("Combustion burn duration must be positive");
    }
    const sigmaDeg = clamp(burnDeg * 0.5, 6, 36);
    const harmonics = [];
    const count = model.events.length;
    const limit = Math.min(256, Math.ceil(0.7 * model.cycleDeg / sigmaDeg));
    for (let order = 1; order <= limit; order++) {
      const omega = TAU * order / (model.cycleDeg * Math.PI / 180);
      const attenuation = Math.exp(-0.5 * (sigmaDeg * Math.PI / 180 * omega) ** 2);
      if (attenuation < 1e-5) break;
      let cos = 0, sin = 0;
      for (const eventDeg of model.events) {
        const phase = omega * eventDeg * Math.PI / 180;
        cos += Math.cos(phase);
        sin += Math.sin(phase);
      }
      harmonics.push({
        omega,
        cos: count ? 2 * attenuation * cos / count : 0,
        sin: count ? 2 * attenuation * sin / count : 0,
      });
    }
    return Object.freeze({ cycleDeg: model.cycleDeg, firingCount: count, harmonics: Object.freeze(harmonics) });
  }

  function averageTorqueMultiplier(startRad, deltaRad, profile, strength) {
    if (!Number.isFinite(startRad) || !Number.isFinite(deltaRad) || deltaRad < 0 ||
        !profile || !Array.isArray(profile.harmonics) || !Number.isFinite(strength)) {
      throw new TypeError("A finite crank interval, pulse profile and strength are required");
    }
    if (!profile.firingCount || strength <= 0) return 1;
    const midpoint = startRad + deltaRad * 0.5;
    let pulse = 1;
    for (const h of profile.harmonics) {
      const halfSpan = h.omega * deltaRad * 0.5;
      const sinc = Math.abs(halfSpan) < 1e-8 ? 1 : Math.sin(halfSpan) / halfSpan;
      pulse += sinc * (h.cos * Math.cos(h.omega * midpoint) + h.sin * Math.sin(h.omega * midpoint));
    }
    return Math.max(0, 1 + clamp(strength, 0, 0.75) * (pulse - 1));
  }

  function rippleStrength(firingPerRev) {
    if (!Number.isFinite(firingPerRev) || firingPerRev < 0) {
      throw new RangeError("Firing frequency must be finite and nonnegative");
    }
    return firingPerRev === 0 ? 0 : clamp(0.55 / Math.sqrt(firingPerRev), 0.12, 0.65);
  }

  G.EngineForgeDynamics = { cycleDegrees, createFiringModel, createPulseProfile, averageTorqueMultiplier, rippleStrength };
  if (typeof module !== "undefined") module.exports = G.EngineForgeDynamics;
})(typeof window === "undefined" ? globalThis : window);
