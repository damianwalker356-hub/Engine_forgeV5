import { CATALOG, getLayout, getFuel, getMaterial } from "../catalog.js";

export const FORMAT_VERSION = 2;
export const SCHEMA_VERSION = 1;

export const DEFAULT_SPEC = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  familyName: "Engine Family",
  year: 2026,
  variantName: "Street 1",
  layout: "I",
  cylinderCount: 4,
  bankAngleDeg: 0,
  boreMm: 86,
  strokeMm: 86,
  rodMm: 143,
  compressionRatio: 10.5,
  blockMaterial: "aluminum-a356",
  headMaterial: "aluminum-a356",
  linerMaterial: "steel-4130",
  pistonMaterial: "aluminium-forged",
  rodMaterial: "steel-4340",
  crankMaterial: "steel-4340",
  crankType: "cross-plane",
  pistonType: "forged",
  balanceShaft: "none",
  valvetrain: "dohc",
  valvesPerCylinder: 4,
  intakeValveDiameterMm: 34,
  exhaustValveDiameterMm: 29,
  camLiftMm: 9,
  camDurationDeg: 220,
  lsaDeg: 110,
  vvt: "none",
  revLimitRpm: 8200,
  aspiration: "na",
  boostPsi: 0,
  turboSizeMm: 58,
  intercooler: "none",
  intakeType: "plenum",
  runnerLengthMm: 300,
  fuel: "pump-gas",
  octaneOverride: 93,
  injection: "port",
  afr: 14.7,
  ignitionAdvanceDeg: 20,
  headerType: "4-2-1",
  primaryLengthMm: 520,
  primaryDiameterMm: 42,
  collector: "4-1",
  exhaustType: "dual",
  coolingCapacity: "std",
  oilSystem: "wet",
  hybridType: "none",
  motorKw: 0,
  batteryKwh: 0,
  throttle: 0,
  dynoLoad: 0,
  starterEnabled: false,
  cycle: "4s",
  engineeringEffort: "production",
  quality: "medium",
});

export const STRUCTURAL_KEYS = Object.freeze([
  "layout", "cylinderCount", "bankAngleDeg", "boreMm", "strokeMm", "rodMm",
  "compressionRatio", "blockMaterial", "headMaterial", "linerMaterial",
  "pistonMaterial", "rodMaterial", "crankMaterial", "crankType", "pistonType",
  "balanceShaft", "valvetrain", "valvesPerCylinder", "intakeValveDiameterMm",
  "exhaustValveDiameterMm", "camLiftMm", "camDurationDeg", "lsaDeg", "vvt",
  "revLimitRpm", "aspiration", "turboSizeMm", "intercooler", "intakeType",
  "runnerLengthMm", "fuel", "injection", "headerType", "primaryLengthMm",
  "primaryDiameterMm", "collector", "exhaustType", "coolingCapacity", "oilSystem",
  "hybridType", "motorKw", "batteryKwh", "cycle", "engineeringEffort", "quality",
]);

export const LIVE_KEYS = Object.freeze([
  "throttle", "boostPsi", "ignitionAdvanceDeg", "dynoLoad", "starterEnabled", "afr",
]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

export function cloneSpec(spec) {
  return JSON.parse(JSON.stringify(spec));
}

export function validateSpec(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Engine spec must be a JSON object.");
  }

  const next = { ...cloneSpec(DEFAULT_SPEC), ...cloneSpec(input), schemaVersion: SCHEMA_VERSION };
  const layout = getLayout(next.layout);
  next.layout = layout.id;
  next.familyName = String(next.familyName || "Engine Family").slice(0, 40);
  next.variantName = String(next.variantName || "Variant 1").slice(0, 40);
  next.year = Math.round(clamp(finite(next.year, 2026), 1886, 2100));
  next.cylinderCount = layout.electric ? 0 : Math.round(clamp(finite(next.cylinderCount, layout.defaultCylinders), 1, 64));
  if (!layout.cylinderCounts.includes(next.cylinderCount)) {
    const nearest = layout.cylinderCounts.reduce((best, count) =>
      Math.abs(count - next.cylinderCount) < Math.abs(best - next.cylinderCount) ? count : best,
    layout.cylinderCounts[0]);
    next.cylinderCount = nearest;
  }
  next.bankAngleDeg = clamp(finite(next.bankAngleDeg, layout.defaultBankAngle), layout.bankMin ?? 0, layout.bankMax ?? 180);
  next.boreMm = clamp(finite(next.boreMm, 86), 20, 300);
  next.strokeMm = clamp(finite(next.strokeMm, 86), 20, 300);
  next.rodMm = clamp(finite(next.rodMm, 143), 40, 600);
  const minimumRod = next.strokeMm * 1.2;
  if (!layout.electric && !layout.rotary && next.rodMm < minimumRod) {
    next.rodMm = minimumRod;
  }
  next.compressionRatio = clamp(finite(next.compressionRatio, 10.5), 1.01, 30);
  next.camLiftMm = clamp(finite(next.camLiftMm, 9), 1, 30);
  next.camDurationDeg = clamp(finite(next.camDurationDeg, 220), 120, 360);
  next.lsaDeg = clamp(finite(next.lsaDeg, 110), 80, 140);
  next.intakeValveDiameterMm = clamp(finite(next.intakeValveDiameterMm, 34), 6, 100);
  next.exhaustValveDiameterMm = clamp(finite(next.exhaustValveDiameterMm, 29), 6, 95);
  next.valvesPerCylinder = clamp(Math.round(finite(next.valvesPerCylinder, 4)), 1, 6);
  next.revLimitRpm = clamp(Math.round(finite(next.revLimitRpm, 8200)), 500, 30000);
  next.boostPsi = clamp(finite(next.boostPsi, 0), 0, 200);
  next.turboSizeMm = clamp(finite(next.turboSizeMm, 58), 30, 180);
  next.runnerLengthMm = clamp(finite(next.runnerLengthMm, 300), 50, 1000);
  next.afr = clamp(finite(next.afr, 14.7), 6, 40);
  next.ignitionAdvanceDeg = clamp(finite(next.ignitionAdvanceDeg, 20), 0, 60);
  next.primaryLengthMm = clamp(finite(next.primaryLengthMm, 520), 80, 1500);
  next.primaryDiameterMm = clamp(finite(next.primaryDiameterMm, 42), 10, 120);
  next.motorKw = clamp(finite(next.motorKw, 0), 0, 1500);
  next.batteryKwh = clamp(finite(next.batteryKwh, 0), 0, 250);
  next.throttle = clamp(finite(next.throttle, 0), 0, 1);
  next.dynoLoad = clamp(finite(next.dynoLoad, 0), 0, 1);
  next.starterEnabled = Boolean(next.starterEnabled);

  if (!CATALOG.valvetrains.some((entry) => entry.id === next.valvetrain)) next.valvetrain = "dohc";
  if (!CATALOG.aspirations.some((entry) => entry.id === next.aspiration)) next.aspiration = "na";
  if (!CATALOG.fuels.some((entry) => entry.id === next.fuel)) next.fuel = "pump-gas";
  if (!CATALOG.intercoolers.some((entry) => entry.id === next.intercooler)) next.intercooler = "none";
  if (!CATALOG.oilSystems.some((entry) => entry.id === next.oilSystem)) next.oilSystem = "wet";
  if (!CATALOG.coolingSystems.some((entry) => entry.id === next.coolingCapacity)) next.coolingCapacity = "std";
  if (!CATALOG.headers.some((entry) => entry.id === next.headerType)) next.headerType = "4-2-1";
  if (!CATALOG.hybridTypes.some((entry) => entry.id === next.hybridType)) next.hybridType = "none";
  if (!CATALOG.materials.some((entry) => entry.id === next.blockMaterial)) next.blockMaterial = "aluminum-a356";
  if (!CATALOG.materials.some((entry) => entry.id === next.headMaterial)) next.headMaterial = "aluminum-a356";
  if (!CATALOG.materials.some((entry) => entry.id === next.linerMaterial)) next.linerMaterial = "steel-4130";
  if (!CATALOG.materials.some((entry) => entry.id === next.pistonMaterial)) next.pistonMaterial = "aluminium-forged";
  if (!CATALOG.materials.some((entry) => entry.id === next.rodMaterial)) next.rodMaterial = "steel-4340";
  if (!CATALOG.materials.some((entry) => entry.id === next.crankMaterial)) next.crankMaterial = "steel-4340";

  const changes = [];
  if (next.rodMm !== finite(input.rodMm, next.rodMm)) changes.push("rodMm");
  if (layout.electric) next.aspiration = "na";
  if (next.aspiration === "na") next.boostPsi = 0;

  return Object.freeze({ spec: Object.freeze(next), changes, fuel: getFuel(next.fuel), layout, blockMaterial: getMaterial(next.blockMaterial) });
}

export function createSpecStore(initial = DEFAULT_SPEC) {
  let current = validateSpec(initial).spec;
  const listeners = new Set();
  const emit = (patch) => {
    for (const listener of listeners) listener({ spec: cloneSpec(current), changedKeys: patch.changedKeys, structuralChanged: patch.structuralChanged });
  };
  return {
    get spec() { return cloneSpec(current); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    set(patch) {
      const next = validateSpec({ ...cloneSpec(current), ...patch });
      const old = current;
      const changedKeys = [];
      for (const key of Object.keys({ ...old, ...next.spec })) {
        if (JSON.stringify(old[key]) !== JSON.stringify(next.spec[key])) changedKeys.push(key);
      }
      current = next.spec;
      const structuralChanged = changedKeys.some((key) => STRUCTURAL_KEYS.includes(key));
      emit({ changedKeys, structuralChanged });
      return { spec: cloneSpec(current), changedKeys, structuralChanged };
    },
    replace(value) {
      const next = validateSpec(value);
      const old = current;
      const changedKeys = [];
      for (const key of Object.keys({ ...old, ...next.spec })) {
        if (JSON.stringify(old[key]) !== JSON.stringify(next.spec[key])) changedKeys.push(key);
      }
      current = next.spec;
      const structuralChanged = changedKeys.some((key) => STRUCTURAL_KEYS.includes(key));
      emit({ changedKeys, structuralChanged });
      return cloneSpec(current);
    },
  };
}

export function exportSpec(spec) {
  const validated = validateSpec(spec).spec;
  return JSON.stringify({ app: "Engine Forge", formatVersion: FORMAT_VERSION, schemaVersion: SCHEMA_VERSION, spec: validated }, null, 2);
}

export function importSpec(text) {
  let parsed;
  try {
    parsed = typeof text === "string" ? JSON.parse(text) : text;
  } catch (error) {
    throw new SyntaxError(`Invalid Engine Forge JSON: ${error.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("Engine Forge save must contain a JSON object.");
  }
  if (parsed.app !== undefined && parsed.app !== "Engine Forge") {
    throw new TypeError("This file is not an Engine Forge engine.");
  }
  if (parsed.formatVersion !== undefined &&
      (!Number.isInteger(parsed.formatVersion) || parsed.formatVersion < 1 || parsed.formatVersion > FORMAT_VERSION)) {
    throw new TypeError(`Unsupported Engine Forge format version: ${parsed.formatVersion}.`);
  }
  return validateSpec(parsed.spec || parsed).spec;
}
