export const CATALOG = Object.freeze({
  layouts: [
    { id: "I", name: "Inline", shortName: "I", banks: 1, cylinderCounts: [1, 2, 3, 4, 5, 6, 8, 12], defaultCylinders: 4, defaultBankAngle: 0 },
    { id: "V", name: "V Engine", shortName: "V", banks: 2, cylinderCounts: [6, 8, 10, 12, 16], defaultCylinders: 8, defaultBankAngle: 90, bankMin: 30, bankMax: 180 },
    { id: "B", name: "Boxer", shortName: "B", banks: 2, cylinderCounts: [4, 6, 8], defaultCylinders: 4, defaultBankAngle: 180 },
    { id: "F", name: "Flat", shortName: "F", banks: 2, cylinderCounts: [4, 6, 8, 12], defaultCylinders: 6, defaultBankAngle: 180 },
    { id: "W", name: "W Engine", shortName: "W", banks: 4, cylinderCounts: [8, 12, 16, 24], defaultCylinders: 12, defaultBankAngle: 72, bankMin: 30, bankMax: 120 },
    { id: "W3", name: "W/Y Engine", shortName: "W3", banks: 3, cylinderCounts: [3, 6, 9, 12, 18], defaultCylinders: 6, defaultBankAngle: 60, bankMin: 30, bankMax: 120 },
    { id: "X", name: "X Engine", shortName: "X", banks: 4, cylinderCounts: [8, 12, 16, 24, 32], defaultCylinders: 16, defaultBankAngle: 90, bankMin: 45, bankMax: 120 },
    { id: "H", name: "H Engine", shortName: "H", banks: 2, cylinderCounts: [8, 16, 24], defaultCylinders: 16, defaultBankAngle: 180 },
    { id: "U", name: "U/Twin-bank", shortName: "U", banks: 2, cylinderCounts: [4, 8, 12, 16], defaultCylinders: 8, defaultBankAngle: 180 },
    { id: "SQ", name: "Square Four", shortName: "SQ", banks: 2, cylinderCounts: [4], defaultCylinders: 4, defaultBankAngle: 180 },
    { id: "AX", name: "Axial/Swashplate", shortName: "AX", banks: 1, cylinderCounts: [3, 5, 7], defaultCylinders: 5, defaultBankAngle: 0 },
    { id: "R", name: "Radial", shortName: "R", banks: 1, cylinderCounts: [3, 5, 7, 9, 14, 18, 28, 36], defaultCylinders: 9, defaultBankAngle: 0 },
    { id: "OP", name: "Opposed-piston", shortName: "OP", banks: 1, cylinderCounts: [1, 2, 3, 4, 6, 12], defaultCylinders: 3, defaultBankAngle: 0 },
    { id: "D", name: "Deltic", shortName: "D", banks: 3, cylinderCounts: [9, 18], defaultCylinders: 18, defaultBankAngle: 60 },
    { id: "WK", name: "Wankel Rotary", shortName: "WK", rotary: true, banks: 1, cylinderCounts: [1, 2, 3, 4], defaultCylinders: 2, defaultBankAngle: 0 },
    { id: "EV", name: "Electric Motor", shortName: "EV", electric: true, banks: 0, cylinderCounts: [0], defaultCylinders: 0, defaultBankAngle: 0 },
  ],
  valvetrains: [
    { id: "flathead", name: "Flathead", camshafts: 0, pushrod: false, double: false },
    { id: "ohv", name: "Pushrod / OHV", camshafts: 1, pushrod: true, double: false },
    { id: "sohc", name: "SOHC", camshafts: 1, pushrod: false, double: false },
    { id: "dohc", name: "DOHC", camshafts: 2, pushrod: false, double: true },
    { id: "desmo", name: "Desmodromic", camshafts: 2, pushrod: false, double: true },
  ],
  aspirations: [
    { id: "na", name: "Naturally Aspirated", kind: "na", boostAllowed: false },
    { id: "single-turbo", name: "Single Turbo", kind: "turbo", units: 1, boostAllowed: true },
    { id: "twin-turbo", name: "Twin Turbo", kind: "turbo", units: 2, boostAllowed: true },
    { id: "sequential-turbo", name: "Sequential Turbo", kind: "turbo", units: 1.6, boostAllowed: true },
    { id: "roots", name: "Roots Supercharger", kind: "supercharger", boostAllowed: true },
    { id: "twin-screw", name: "Twin-Screw Supercharger", kind: "supercharger", boostAllowed: true },
    { id: "centrifugal", name: "Centrifugal Supercharger", kind: "supercharger", boostAllowed: true },
  ],
  fuels: [
    { id: "pump-gas", name: "Pump gasoline", phase: "liquid", ignition: "spark", octane: 93, stoichAFr: 14.7, lowerHeatingMJkg: 44.0 },
    { id: "race-gas", name: "Race gasoline", phase: "liquid", ignition: "spark", octane: 100, stoichAFr: 14.7, lowerHeatingMJkg: 44.0 },
    { id: "ethanol-e85", name: "E85", phase: "liquid", ignition: "spark", octane: 105, stoichAFr: 9.8, lowerHeatingMJkg: 29.7 },
    { id: "methanol", name: "Methanol", phase: "liquid", ignition: "spark", octane: 110, stoichAFr: 6.47, lowerHeatingMJkg: 20.0 },
    { id: "diesel", name: "Diesel", phase: "liquid", ignition: "compression", octane: 0, cetane: 55, stoichAFr: 14.5, lowerHeatingMJkg: 42.8 },
    { id: "lpg", name: "LPG", phase: "gas", ignition: "spark", octane: 108, stoichAFr: 15.5, lowerHeatingMJkg: 46.1 },
  ],
  materials: [
    { id: "cast-iron", name: "Grey Cast Iron", group: "Cast Iron", densityKgL: 7.15, yieldMPa: 250, tensileMPa: 300, conductivity: 52, costIndex: 1.0, roughness: 0.48, metalness: 0.78, color: "#4e5358" },
    { id: "cgi", name: "Compacted Graphite Iron", group: "Cast Iron", densityKgL: 7.05, yieldMPa: 480, tensileMPa: 650, conductivity: 35, costIndex: 2.0, roughness: 0.42, metalness: 0.82, color: "#555a5d" },
    { id: "aluminum-a356", name: "A356 Aluminium", group: "Aluminium", densityKgL: 2.68, yieldMPa: 160, tensileMPa: 230, conductivity: 145, costIndex: 1.35, roughness: 0.24, metalness: 0.92, color: "#aeb5ba" },
    { id: "aluminium-forged", name: "Forged 2618 Aluminium", group: "Aluminium", densityKgL: 2.76, yieldMPa: 330, tensileMPa: 420, conductivity: 150, costIndex: 2.6, roughness: 0.18, metalness: 0.94, color: "#bbc1c5" },
    { id: "steel-4130", name: "4130 Alloy Steel", group: "Steel", densityKgL: 7.85, yieldMPa: 650, tensileMPa: 760, conductivity: 42, costIndex: 1.8, roughness: 0.22, metalness: 0.96, color: "#7a7f83" },
    { id: "steel-4340", name: "4340 Forged Steel", group: "Steel", densityKgL: 7.85, yieldMPa: 940, tensileMPa: 1080, conductivity: 44, costIndex: 3.2, roughness: 0.20, metalness: 0.96, color: "#74797d" },
    { id: "steel-300m", name: "300M Ultra-high-strength Steel", group: "Steel", densityKgL: 7.86, yieldMPa: 1500, tensileMPa: 1900, conductivity: 38, costIndex: 5.2, roughness: 0.18, metalness: 0.97, color: "#858a8d" },
    { id: "magnesium", name: "Magnesium Alloy", group: "Magnesium", densityKgL: 1.82, yieldMPa: 230, tensileMPa: 300, conductivity: 96, costIndex: 2.8, roughness: 0.32, metalness: 0.88, color: "#6e7477" },
    { id: "titanium", name: "Titanium Ti-6Al-4V", group: "Titanium", densityKgL: 4.43, yieldMPa: 880, tensileMPa: 950, conductivity: 7, costIndex: 6.5, roughness: 0.16, metalness: 0.9, color: "#777c80" },
  ],
  headers: [
    { id: "log", name: "Log / Cast manifold", costIndex: 1.0, scavenging: 0.02 },
    { id: "4-1", name: "4-1 Tubular", costIndex: 2.4, scavenging: 0.10 },
    { id: "4-2-1", name: "4-2-1 Tri-Y", costIndex: 3.2, scavenging: 0.13 },
  ],
  intercoolers: [
    { id: "none", name: "No intercooler", efficiency: 0 },
    { id: "air-air", name: "Air-to-air", efficiency: 0.68 },
    { id: "air-water", name: "Air-to-water", efficiency: 0.82 },
  ],
  oilSystems: [
    { id: "wet", name: "Wet sump" },
    { id: "dry", name: "Dry sump" },
  ],
  coolingSystems: [
    { id: "small", name: "Compact radiator", capacityKw: 35 },
    { id: "std", name: "Standard radiator", capacityKw: 55 },
    { id: "race", name: "Race radiator", capacityKw: 95 },
  ],
  hybridTypes: [
    { id: "none", name: "None" },
    { id: "mild", name: "Mild hybrid" },
    { id: "parallel", name: "Parallel hybrid" },
    { id: "p2", name: "P2 hybrid" },
  ],
  presets: [
    { id: "i4", name: "Inline-4 Street", spec: { layout: "I", cylinderCount: 4, bankAngleDeg: 0, boreMm: 86, strokeMm: 86, rodMm: 143, compressionRatio: 10.5, valvetrain: "dohc", valvesPerCylinder: 4, aspiration: "na", fuel: "pump-gas" } },
    { id: "v8", name: "Pushrod V8", spec: { layout: "V", cylinderCount: 8, bankAngleDeg: 90, boreMm: 104, strokeMm: 92, rodMm: 156, compressionRatio: 10.5, blockMaterial: "cast-iron", headMaterial: "aluminum-a356", linerMaterial: "steel-4130", pistonMaterial: "aluminium-forged", rodMaterial: "steel-4340", crankMaterial: "steel-4340", valvetrain: "ohv", valvesPerCylinder: 2, aspiration: "na", fuel: "pump-gas" } },
    { id: "v8-twin", name: "Twin-Turbo V8", spec: { layout: "V", cylinderCount: 8, bankAngleDeg: 90, boreMm: 92, strokeMm: 86, rodMm: 148, compressionRatio: 9.3, valvetrain: "dohc", valvesPerCylinder: 4, aspiration: "twin-turbo", boostPsi: 18, fuel: "race-gas" } },
    { id: "i6-turbo", name: "Inline-6 Turbo", spec: { layout: "I", cylinderCount: 6, bankAngleDeg: 0, boreMm: 86, strokeMm: 86, rodMm: 145, compressionRatio: 9.5, valvetrain: "dohc", valvesPerCylinder: 4, aspiration: "single-turbo", boostPsi: 16, fuel: "pump-gas" } },
    { id: "flat6", name: "Flat-6 Sports", spec: { layout: "F", cylinderCount: 6, bankAngleDeg: 180, boreMm: 102, strokeMm: 81.5, rodMm: 137, compressionRatio: 12.5, valvetrain: "dohc", valvesPerCylinder: 4, aspiration: "na", fuel: "race-gas" } },
    { id: "v12", name: "V12 60°", spec: { layout: "V", cylinderCount: 12, bankAngleDeg: 60, boreMm: 86, strokeMm: 81, rodMm: 150, compressionRatio: 12, valvetrain: "dohc", valvesPerCylinder: 4, aspiration: "na", fuel: "race-gas" } },
    { id: "radial9", name: "Radial-9", spec: { layout: "R", cylinderCount: 9, bankAngleDeg: 0, boreMm: 146, strokeMm: 162, rodMm: 295, compressionRatio: 7, valvetrain: "ohv", valvesPerCylinder: 2, aspiration: "centrifugal", boostPsi: 12, fuel: "leaded-race" } },
    { id: "diesel-i4", name: "Diesel Inline-4", spec: { layout: "I", cylinderCount: 4, bankAngleDeg: 0, boreMm: 88, strokeMm: 92, rodMm: 154, compressionRatio: 18, valvetrain: "dohc", valvesPerCylinder: 4, aspiration: "single-turbo", boostPsi: 26, fuel: "diesel" } },
  ],
});

export function getLayout(id) {
  return CATALOG.layouts.find((layout) => layout.id === id) || CATALOG.layouts[0];
}

export function getMaterial(id) {
  return CATALOG.materials.find((material) => material.id === id) || CATALOG.materials[2];
}

export function getFuel(id) {
  return CATALOG.fuels.find((fuel) => fuel.id === id) || CATALOG.fuels[0];
}
