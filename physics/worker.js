"use strict";

importScripts("../enginePhysics.js");

let engine = null;
let timer = null;
let controls = { throttle: 0, dynamometerLoadNm: 0, ignitionAdvanceRad: 20 * Math.PI / 180, starterEnabled: false };
let telemetryTimer = null;
let running = false;
let revLimitRpm = 30000;

function postTelemetry() {
  if (!engine) return;
  const telemetry = engine.getTelemetry();
  self.postMessage({ type: "telemetry", telemetry });
}

self.onmessage = (event) => {
  const message = event.data || {};
  if (message.type === "init") {
    if (timer) clearInterval(timer);
    if (telemetryTimer) clearInterval(telemetryTimer);
    engine = message.config ? new self.EnginePhysics(message.config) : null;
    controls = {
      throttle: 0,
      dynamometerLoadNm: 0,
      ignitionAdvanceRad: (message.initialIgnitionAdvanceDeg ?? 20) * Math.PI / 180,
      starterEnabled: false,
    };
    revLimitRpm = Number(message.revLimitRpm) || 30000;
    running = false;
    postTelemetry();
  } else if (message.type === "controls") {
    controls = {
      throttle: Math.max(0, Math.min(1, Number(message.throttle) || 0)),
      dynamometerLoadNm: Math.max(0, Number(message.dynoLoadNm) || 0),
      ignitionAdvanceRad: Math.max(0, Math.min(60 * Math.PI / 180, (Number(message.ignitionAdvanceDeg) || 20) * Math.PI / 180)),
      starterEnabled: Boolean(message.starterEnabled),
    };
  } else if (message.type === "start") {
    if (!engine) return;
    running = true;
    engine.start();
    if (!timer) {
      timer = setInterval(() => {
        if (!running || !engine) return;
        const rpm = engine.rpm;
        const limitedControls = rpm >= revLimitRpm
          ? { ...controls, throttle: 0 }
          : controls;
        engine.step(1 / 240, limitedControls);
        if (engine.rpm > revLimitRpm) {
          engine.angularVelocityRadPerS = revLimitRpm * Math.PI * 2 / 60;
        }
      }, 1000 / 240);
    }
    if (!telemetryTimer) telemetryTimer = setInterval(postTelemetry, 50);
  } else if (message.type === "stop") {
    running = false;
    controls.starterEnabled = false;
    engine?.stop();
  } else if (message.type === "pause") {
    running = false;
  } else if (message.type === "reset") {
    if (!engine) return;
    engine.reset();
    running = false;
  }
};
