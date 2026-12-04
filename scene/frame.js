export const ASSEMBLY_COORDINATES = Object.freeze({
  units: "meters",
  crankshaftAxis: "world +Z",
  cylinderRowAxis: "world +X",
  bankTiltAxis: "world +Z",
  verticalAxis: "world +Y",
  positiveBankAngle: "bank counterclockwise in the X/Y plane",
});

export function createAssemblyFrame(spec) {
  const bore = Math.max(0.020, spec.boreMm / 1000);
  const stroke = Math.max(0.020, spec.strokeMm / 1000);
  const rod = Math.max(stroke * 0.55, spec.rodMm / 1000);
  const crankRadius = stroke * 0.5;
  const pitch = bore * 1.20;
  const compressionHeight = clamp(bore * 0.30, 0.026, 0.070);
  const clearance = clamp(bore * 0.012, 0.001, 0.007);
  const deckHeight = rod + crankRadius + compressionHeight + clearance;
  const headHeight = clamp(bore * 0.52, 0.045, 0.155);
  const coverHeight = clamp(bore * 0.26, 0.022, 0.055);
  const deckY = deckHeight;
  const headDeckY = deckHeight + headHeight;
  const layout = spec.layout;
  const bankCount = getBankCount(layout);
  const cylindersPerBank = distributeBankCounts(layout, spec.cylinderCount, bankCount);
  const rowLength = Math.max(pitch * cylindersPerBank[0], bore * 1.8);
  const blockWidth = rowLength + bore * 0.48;
  const blockDepth = clamp(bore * 1.56, 0.115, 0.220);
  const bankAngles = [];

  for (let bank = 0; bank < bankCount; bank++) {
    if (layout === "V") bankAngles.push((bank === 0 ? -1 : 1) * spec.bankAngleDeg * Math.PI / 360);
    else if (["B", "F", "H", "U"].includes(layout))
      bankAngles.push((bank === 0 ? -1 : 1) * Math.PI / 2);
    else if (["W", "X"].includes(layout))
      bankAngles.push((-1.5 + bank) * spec.bankAngleDeg * Math.PI / 360);
    else if (["W3", "D"].includes(layout))
      bankAngles.push((-1 + bank) * spec.bankAngleDeg * Math.PI / 360);
    else bankAngles.push(0);
  }

  const banks = bankAngles.map((angle, bankIndex) => {
    const count = cylindersPerBank[bankIndex] || 0;
    const rowStart = -(count - 1) * pitch * 0.5;
    const cylinderCenters = [];
    const intakePorts = [];
    const exhaustPorts = [];
    const camAxes = [];

    for (let localIndex = 0; localIndex < count; localIndex++) {
      const localX = rowStart + localIndex * pitch;
      const cylinderCenter = transformPoint({ x: localX, y: deckY, z: 0 }, angle);
      const axisLength = normalizeVector({ x: -Math.sin(angle), y: Math.cos(angle), z: 0 });
      cylinderCenters.push({
        globalIndex: bankIndex * Math.max(1, count) + localIndex,
        bankIndex,
        localIndex,
        local: { x: localX, y: deckY, z: 0 },
        world: cylinderCenter,
        axis: axisLength,
      });

      intakePorts.push(transformPoint({
        x: localX,
        y: deckY + bore * 0.14,
        z: bankIndex % 2 === 0 ? -bore * 0.35 : bore * 0.35,
      }, angle));
      exhaustPorts.push(transformPoint({
        x: localX,
        y: deckY + bore * 0.08,
        z: bankIndex % 2 === 0 ? bore * 0.35 : -bore * 0.35,
      }, angle));

      if (localIndex === 0) {
        camAxes.push({
          center: transformPoint({ x: localX, y: headDeckY + coverHeight * 0.5, z: 0 }, angle),
          axis: normalizeVector({ x: Math.cos(angle), y: Math.sin(angle), z: 0 }),
        });
      }
    }

    return {
      index: bankIndex,
      angle,
      cylinderCount: count,
      rowStart,
      pitch,
      transformPoint: (localPoint) => transformPoint(localPoint, angle),
      blockCenter: transformPoint({ x: 0, y: deckY * 0.5, z: 0 }, angle),
      deckCenter: transformPoint({ x: 0, y: deckY, z: 0 }, angle),
      headCenter: transformPoint({ x: 0, y: deckY + headHeight * 0.5, z: 0 }, angle),
      coverCenter: transformPoint({ x: 0, y: headDeckY + coverHeight * 0.5, z: 0 }, angle),
      cylinderCenters,
      intakePorts,
      exhaustPorts,
      camAxes,
    };
  });

  const crankshaftLength = clamp(blockWidth * 1.04, pitch * 2.0, pitch * Math.max(1, spec.cylinderCount) * 1.10);
  const crankshaftCenter = { x: 0, y: crankRadius * 0.15, z: 0 };
  const frontCover = { x: 0, y: deckY * 0.28, z: -crankshaftLength * 0.52 };
  const rearCoupling = { x: 0, y: crankRadius * 0.15, z: crankshaftLength * 0.52 };
  const bellhousing = { x: 0, y: crankRadius * 0.05, z: crankshaftLength * 0.58 };
  const oilPanRail = { x: 0, y: -crankRadius - bore * 0.12, z: 0 };
  const standMounts = [
    { x: -blockWidth * 0.38, y: -bore * 0.06, z: 0 },
    { x: blockWidth * 0.38, y: -bore * 0.06, z: 0 },
  ];

  return {
    units: "meters",
    coordinateConvention: ASSEMBLY_COORDINATES,
    layout,
    cylinderCount: spec.cylinderCount,
    bore,
    stroke,
    rod,
    crankRadius,
    pitch,
    compressionHeight,
    clearance,
    deckHeight,
    headHeight,
    coverHeight,
    headDeckY,
    bankCount,
    cylindersPerBank,
    rowLength,
    blockWidth,
    blockDepth,
    crankshaftLength,
    banks,
    sockets: {
      crankshaft: { axis: { x: 0, y: 0, z: 1 }, center: crankshaftCenter, length: crankshaftLength },
      crankshaftFront: frontCover,
      crankshaftRear: rearCoupling,
      frontCover,
      rearCoupling,
      bellhousing,
      oilPanRail,
      standMounts,
    },
  };
}

export function bankWorldPoint(frame, bankIndex, localPoint) {
  const bank = frame.banks[bankIndex];
  if (!bank) return { x: localPoint.x, y: localPoint.y, z: localPoint.z };
  return transformPoint(localPoint, bank.angle);
}

export function cylinderWorldPoint(frame, bankIndex, localIndex) {
  const bank = frame.banks[bankIndex];
  return bank?.cylinderCenters[localIndex]?.world
    ? { ...bank.cylinderCenters[localIndex].world }
    : { x: 0, y: 0, z: 0 };
}

function transformPoint(point, angle) {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return {
    x: point.x * cosine - point.y * sine,
    y: point.x * sine + point.y * cosine,
    z: point.z,
  };
}

function normalizeVector(vector) {
  const length = Math.hypot(vector.x, vector.y, vector.z) || 1;
  return { x: vector.x / length, y: vector.y / length, z: vector.z / length };
}

function getBankCount(layout) {
  if (["I", "R", "AX", "OP", "SQ", "WK", "EV"].includes(layout)) return 1;
  if (["W3", "D"].includes(layout)) return 3;
  if (["W", "X"].includes(layout)) return 4;
  return 2;
}

function distributeBankCounts(layout, cylinderCount, bankCount) {
  if (cylinderCount <= 0) return Array.from({ length: bankCount }, () => 0);
  if (bankCount === 1) return [cylinderCount];
  const counts = Array.from({ length: bankCount }, (_, index) =>
    Math.floor((cylinderCount + bankCount - index - 1) / bankCount));
  let remaining = cylinderCount - counts.reduce((sum, count) => sum + count, 0);
  for (let index = 0; remaining > 0; index = (index + 1) % bankCount) {
    counts[index]++;
    remaining--;
  }
  return counts;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
