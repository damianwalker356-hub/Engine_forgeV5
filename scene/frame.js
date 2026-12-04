export function createAssemblyFrame(spec) {
  const bore = spec.boreMm / 1000;
  const stroke = spec.strokeMm / 1000;
  const rod = spec.rodMm / 1000;
  const crankRadius = stroke * 0.5;
  const pitch = Math.max(bore * 1.18, bore + 0.006);
  const compressionHeight = clamp(bore * 0.32, 0.035, 0.080);
  const clearance = clamp(bore * 0.012, 0.001, 0.008);
  const deckHeight = rod + crankRadius + compressionHeight + clearance;
  const headHeight = clamp(bore * 0.58, 0.045, 0.180);
  const headDeck = deckHeight + headHeight;
  const layout = spec.layout;
  const bankCount = layout === "I" || layout === "R" || layout === "AX" || layout === "OP" || layout === "SQ" || layout === "WK"
    ? 1
    : layout === "W3" || layout === "D"
      ? 3
      : layout === "W" || layout === "X"
        ? 4
        : 2;
  const cylindersPerBank = Math.max(1, Math.ceil(spec.cylinderCount / bankCount));
  const bankAngles = [];
  for (let bank = 0; bank < bankCount; bank++) {
    if (layout === "V") bankAngles.push((bank === 0 ? -1 : 1) * spec.bankAngleDeg * Math.PI / 360);
    else if (layout === "B" || layout === "F" || layout === "H" || layout === "U") bankAngles.push((bank === 0 ? -1 : 1) * Math.PI / 2);
    else if (layout === "W" || layout === "X") bankAngles.push((-1.5 + bank) * spec.bankAngleDeg * Math.PI / 360);
    else if (layout === "W3" || layout === "D") bankAngles.push((-1 + bank) * spec.bankAngleDeg * Math.PI / 360);
    else if (layout === "R") bankAngles.push(0);
    else bankAngles.push(0);
  }

  const banks = bankAngles.map((angle, bank) => {
    const sockets = {
      deck: { x: 0, y: deckHeight * Math.cos(angle), z: 0 },
      intakePorts: [],
      exhaustPorts: [],
      camAxes: [],
    };
    const xs = [];
    const count = bank === bankCount - 1
      ? spec.cylinderCount - bank * cylindersPerBank
      : cylindersPerBank;
    for (let local = 0; local < Math.max(0, count); local++) {
      const x = (local - (count - 1) * 0.5) * pitch;
      xs.push(x);
      const bankX = -Math.sin(angle) * deckHeight + x * Math.cos(angle);
      const bankY = Math.cos(angle) * deckHeight + x * Math.sin(angle);
      sockets.intakePorts.push({ x: bankX - bore * 0.45, y: bankY + bore * 0.15, z: 0 });
      sockets.exhaustPorts.push({ x: bankX + bore * 0.45, y: bankY + bore * 0.15, z: 0 });
    }
    sockets.deck = { x: 0, y: deckHeight, z: 0, angle };
    return { index: bank, angle, cylinderCount: Math.max(0, count), positions: xs, sockets };
  });

  const sockets = {
    crank: { axis: "z", center: { x: 0, y: 0, z: 0 }, crankRadius, rodLength: rod },
    flywheel: { x: -(banks.length ? cylindersPerBank : 1) * pitch * 0.5, y: 0, z: 0 },
    oilPanRail: { x: 0, y: -crankRadius - rod * 0.15, z: 0 },
    frontCover: { x: 0, y: 0, z: (banks.length ? cylindersPerBank : 1) * pitch * 0.5 },
  };

  return Object.freeze({
    bore, stroke, rod, crankRadius, pitch, compressionHeight, clearance,
    deckHeight, headHeight, headDeck, bankCount, cylindersPerBank,
    bankAngles, banks, sockets,
  });
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
