import { CATALOG, getLayout, getFuel, getMaterial } from "../catalog.js";

export class HUD {
  constructor(store) {
    this.store = store;
    this.telemetry = null;
    this.curve = [];
  }

  update(telemetry) {
    this.telemetry = telemetry;
    if (!telemetry) return;
    const rpm = finite(telemetry.rpm);
    const torque = finite(telemetry.totalTorqueNm);
    const horsepower = finite(telemetry.horsepower);
    setText("hudRpm", formatWhole(rpm));
    setText("hudTorque", formatWhole(torque));
    setText("hudPower", formatWhole(horsepower));
    setText("hudBoost", finite(telemetry.boostPsi).toFixed(1));
  }

  updateSpec(spec) {
    const layout = getLayout(spec.layout);
    const fuel = getFuel(spec.fuel);
    const block = getMaterial(spec.blockMaterial);
    const displacementL = Math.PI * 0.25 * (spec.boreMm * 0.001) ** 2 *
      (spec.strokeMm * 0.001) * spec.cylinderCount * 1000;
    setText("hudDisplacement", `${displacementL.toFixed(2)} L`);
    const pistonAreaEstimate = spec.cylinderCount * Math.PI * (spec.boreMm * 0.001) ** 2 * 0.25;
    const weightKg = 75 + displacementL * 22 + spec.cylinderCount * 1.8 + block.densityKgL * spec.cylinderCount * 0.018;
    setText("hudWeight", `${Math.round(weightKg)} kg`);
    const costUsd = 900 + displacementL * 900 + spec.cylinderCount * 620 +
      block.costIndex * 2200 + (spec.aspiration === "na" ? 0 : 4800);
    setText("hudCost", `$${Math.round(costUsd).toLocaleString()}`);
    setText("hudReliability", spec.revLimitRpm > 10000 ? "Limited" : "Good");
    setText("hudEfficiency", spec.ignitionAdvanceDeg > 35 ? "Tuning" : "Estimate");
    const bankBalance = layout.id === "I" && spec.cylinderCount === 4 ? 82
      : layout.id === "V" && spec.bankAngleDeg === 90 ? 84
        : layout.id === "F" ? 96
          : layout.id === "R" ? 88
            : 78;
    setText("hudSmoothness", `${bankBalance}%`);
  }

  addCurvePoint(rpm, torque, horsepower) {
    if (!Number.isFinite(rpm) || !Number.isFinite(torque) || !Number.isFinite(horsepower)) return;
    const existing = this.curve.find((point) => Math.abs(point.rpm - rpm) < 100);
    if (existing) {
      existing.torque = torque;
      existing.horsepower = horsepower;
    } else {
      this.curve.push({ rpm, torque, horsepower });
      this.curve.sort((a, b) => a.rpm - b.rpm);
      if (this.curve.length > 50) this.curve.shift();
    }
    this.draw();
  }

  clearCurve() {
    this.curve.length = 0;
    this.draw();
  }

  draw() {
    const canvas = document.getElementById("hudCurve");
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const context = canvas.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.strokeStyle = "#343b45";
    context.lineWidth = 1;
    for (let index = 1; index < 4; index++) {
      const y = height * index / 4;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    if (this.curve.length < 2) {
      context.fillStyle = "#7d8591";
      context.font = "10px system-ui";
      context.fillText("Run dyno sweep", 10, height - 10);
      return;
    }
    const rpmMax = Math.max(1000, ...this.curve.map((point) => point.rpm));
    const torqueMax = Math.max(1, ...this.curve.map((point) => point.torque));
    const powerMax = Math.max(1, ...this.curve.map((point) => point.horsepower));
    drawSeries(context, this.curve, width, height, rpmMax, torqueMax, "torque");
    drawSeries(context, this.curve, width, height, rpmMax, powerMax, "horsepower");
  }
}

function drawSeries(context, points, width, height, rpmMax, valueMax, key) {
  context.beginPath();
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const x = point.rpm / rpmMax * (width - 8) + 4;
    const y = height - 8 - point[key] / valueMax * (height - 16);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.strokeStyle = key === "torque" ? "#e9a83e" : "#4d89a9";
  context.lineWidth = 2;
  context.stroke();
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function formatWhole(value) {
  return Math.round(value).toLocaleString();
}

function finite(value) {
  return Number.isFinite(value) ? value : 0;
}
