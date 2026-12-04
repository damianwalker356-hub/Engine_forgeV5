(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.EngineForgeSpec = api;
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  "use strict";

  const APP = "Engine Forge";
  const FORMAT_VERSION = 4;
  const SCHEMA_VERSION = 1;
  const bounds = Object.freeze({
    bore: [20, 1000],
    stroke: [10, 1500],
    rod: [10, 3000],
    cyl: [1, 64],
    rows: [1, 8],
    rotors: [1, 12],
    bankAngle: [0, 180],
    cr: [1.01, 50],
    revLimit: [100, 30000],
    boost: [0, 200],
    lambda: [0.1, 5],
  });

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function validateSpec(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new TypeError("Engine spec must be a JSON object.");
    }

    for (const key of Object.keys(bounds)) {
      if (value[key] !== undefined && !Number.isFinite(Number(value[key]))) {
        throw new TypeError(`Engine spec field "${key}" must be a finite number.`);
      }
    }

    const spec = clone(value);
    for (const [key, [min, max]] of Object.entries(bounds)) {
      if (spec[key] === undefined) continue;
      const number = Number(spec[key]);
      if (!Number.isFinite(number)) {
        throw new TypeError(`Engine spec field "${key}" must be a finite number.`);
      }
      spec[key] = Math.min(max, Math.max(min, number));
    }
    if (spec.cyl !== undefined) spec.cyl = Math.round(spec.cyl);
    if (spec.rows !== undefined) spec.rows = Math.round(spec.rows);
    if (spec.rotors !== undefined) spec.rotors = Math.round(spec.rotors);
    if (Number.isFinite(spec.stroke) && Number.isFinite(spec.rod) && spec.rod < spec.stroke * 1.2) {
      spec.rod = spec.stroke * 1.2;
    }
    spec.schemaVersion = SCHEMA_VERSION;
    return spec;
  }

  function exportSpec(value) {
    const spec = validateSpec(value);
    return JSON.stringify({ app: APP, version: FORMAT_VERSION, spec }, null, 2);
  }

  function importSpec(input) {
    let data = input;
    if (typeof input === "string") {
      try {
        data = JSON.parse(input);
      } catch (error) {
        throw new SyntaxError(`Invalid Engine Forge JSON: ${error.message}`);
      }
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new TypeError("Engine Forge save must contain a JSON object.");
    }
    if (data.app !== undefined && data.app !== APP) {
      throw new TypeError("This JSON file is not an Engine Forge save.");
    }
    if (data.version !== undefined &&
        (!Number.isInteger(data.version) || data.version < 1 || data.version > FORMAT_VERSION)) {
      throw new TypeError(`Unsupported Engine Forge save version: ${data.version}.`);
    }
    const spec = data.spec === undefined ? data : data.spec;
    return validateSpec(spec);
  }

  return Object.freeze({ APP, FORMAT_VERSION, SCHEMA_VERSION, validateSpec, exportSpec, importSpec });
});
