import { CATALOG, getLayout } from "./catalog.js";
import { createSpecStore, DEFAULT_SPEC, exportSpec, importSpec } from "./state/spec.js";
import { createPhysicsConfig } from "./physics/adapter.js";
import { GarageScene } from "./scene/garage.js";
import { Hub } from "./ui/hub.js";
import { HUD } from "./ui/hud.js";
import { Topbar } from "./ui/topbar.js";
import { showToast, showBrokenPart, clearBrokenBanner } from "./ui/toasts.js";
import { EngineSound } from "./audio/engine-sound.js";
import { downloadText, exportGLB, exportSTL } from "./tools/export.js";

const STORAGE_KEY = "engine-forge.spec.v2";
const store = createSpecStore(loadSavedSpec());
const hub = new Hub(store);
const hud = new HUD(store);
const topbar = new Topbar(store);
const sound = new EngineSound();

let garage = null;
let worker = null;
let localEngine = null;
let telemetry = null;
let telemetryTimer = null;
let rebuildTimer = 0;
let localAccumulator = 0;
let running = false;
let starter = false;
let dynoSweep = null;
let dynoPoints = [];
let lastFrame = performance.now();

function loadSavedSpec() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? importSpec(saved) : DEFAULT_SPEC;
  } catch {
    showToast("Saved engine could not be loaded.", 4000);
    return DEFAULT_SPEC;
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, exportSpec(store.spec));
  } catch {
    showToast("Could not save locally.", 4000);
  }
}

topbar.bind();
hub.bind();
topbar.sync(store.spec);
hub.sync();
hud.updateSpec(store.spec);

const sceneHost = document.getElementById("sceneHost");
try {
  garage = new GarageScene(sceneHost, store.spec);
  window.EngineForgeQA = {
    garage,
    store,
    hub,
    hud,
    startPhysics,
    stopPhysics,
    repairEngine,
  };
  document.getElementById("sceneStatus").textContent =
    `${getLayout(store.spec.layout).name} · ${store.spec.cylinderCount} cylinder · Live build`;
} catch (error) {
  document.getElementById("sceneStatus").textContent =
    `3D unavailable: ${error.message || "WebGL could not start"}`;
  showToast("The 3D garage could not start. Test controls remain available.", 5000);
}

store.subscribe(({ spec, changedKeys, structuralChanged }) => {
  topbar.sync(spec);
  hub.sync();
  hud.updateSpec(spec);
  persist();
  if (structuralChanged) scheduleRebuild(spec);
  updatePhysicsControls(spec);
});

window.addEventListener("engineforge:action", (event) => handleTopAction(event.detail.action));
window.addEventListener("engineforge:test", (event) => handleTestAction(event.detail.action));

window.addEventListener("engineforge:part-selected", (event) => {
  const detail = event.detail || {};
  document.getElementById("selectedPartName").textContent = detail.name || "Engine component";
  document.getElementById("selectedPartAssembly").textContent = detail.assembly || "Engine assembly";
  document.getElementById("selectedPartBounds").textContent = detail.bounds || "Bounding-box approximation";
  document.getElementById("partInspector").classList.remove("hidden");
});

function scheduleRebuild(spec) {
  clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(() => rebuild(spec), 120);
  document.getElementById("sceneStatus").textContent = "Updating assembly…";
}

function rebuild(spec) {
  try {
    if (garage) {
      garage.setCutaway(false);
      garage.setExploded(false);
    }
    const cutawayButton = document.getElementById("cutawayButton");
    const explodeButton = document.getElementById("explodeButton");
    cutawayButton?.setAttribute("aria-pressed", "false");
    explodeButton?.setAttribute("aria-pressed", "false");
    garage?.build(spec);
    document.getElementById("sceneStatus").textContent =
      `${getLayout(spec.layout).name} · ${spec.cylinderCount} cylinder · Live build`;
  } catch (error) {
    document.getElementById("sceneStatus").textContent = `Build warning: ${error.message}`;
  }

  const previous = telemetry;
  initPhysics(spec, previous ? { rpm: previous.rpm, crankAngleRad: previous.crankAngleRad } : {});
  if (running) startPhysics();
}

function initPhysics(spec, initial = {}) {
  const config = createPhysicsConfig(spec, initial);
  if (!config) {
    stopPhysics();
    telemetry = null;
    localEngine = null;
    showToast("EV-only builds use the motor view and do not run an engine simulator.", 4000);
    return;
  }

  if (worker) {
    worker.postMessage({
      type: "init",
      config,
      initialIgnitionAdvanceDeg: spec.ignitionAdvanceDeg,
      revLimitRpm: spec.revLimitRpm,
    });
    return;
  }

  if (globalThis.EnginePhysics) {
    localEngine = new globalThis.EnginePhysics(config);
  } else {
    showToast("Physics module is unavailable.", 5000);
  }
}

function initWorker() {
  if (!("Worker" in window)) return false;
  try {
    worker = new Worker("./physics/worker.js");
    worker.onmessage = (event) => {
      if (event.data?.type !== "telemetry") return;
      telemetry = event.data.telemetry;
      hud.update(telemetry);
      garage?.animate(telemetry, store.spec);
      sound.update(telemetry, store.spec);
      if (telemetry.brokenParts?.length) showBrokenPart(telemetry.brokenParts[0]);
      if (dynoSweep) collectSweepPoint(telemetry);
    };
    worker.onerror = (error) => {
      console.error("Physics worker failed", error);
      worker?.terminate();
      worker = null;
      showToast("Physics worker stopped; using fixed-step fallback.", 4000);
    };
    return true;
  } catch (error) {
    console.warn("Physics worker unavailable", error);
    return false;
  }
}

function updatePhysicsControls(spec) {
  if (worker) {
    worker.postMessage({
      type: "controls",
      throttle: spec.throttle,
      dynoLoadNm: spec.dynoLoad * estimateDynoLoad(spec),
      ignitionAdvanceDeg: spec.ignitionAdvanceDeg,
      starterEnabled: starter,
    });
  }
  if (localEngine) {
    localEngine.setLiveParameters({
      throttle: spec.throttle,
      dynamometerLoadNm: spec.dynoLoad * estimateDynoLoad(spec),
      ignitionAdvanceRad: spec.ignitionAdvanceDeg * Math.PI / 180,
      starterEnabled: starter,
    });
  }
}

function estimateDynoLoad(spec) {
  const boreM = spec.boreMm / 1000;
  const strokeM = spec.strokeMm / 1000;
  const displacement = Math.PI / 4 * boreM ** 2 * strokeM * spec.cylinderCount;
  return Math.max(20, 1.5e6 * displacement / (4 * Math.PI));
}

function startPhysics() {
  const spec = store.spec;
  if (spec.layout === "EV") {
    showToast("This spec is electric-only. The stand shows a motor instead of pistons.", 4000);
    return;
  }
  running = true;
  if (worker) worker.postMessage({ type: "start" });
  if (localEngine) localEngine.start();
  clearBrokenBanner();
  document.getElementById("brokenBanner").classList.add("hidden");
}

function stopPhysics() {
  running = false;
  starter = false;
  if (worker) worker.postMessage({ type: "stop" });
  if (localEngine) localEngine.stop();
}

initWorker();
initPhysics(store.spec);

function bindTestControls() {
  const throttle = document.getElementById("throttle");
  const boost = document.getElementById("boost");
  const ignition = document.getElementById("ignition");
  const load = document.getElementById("dynoLoad");

  throttle.addEventListener("input", () => {
    const value = Number(throttle.value) / 100;
    document.getElementById("throttleOut").textContent = `${Math.round(value * 100)}%`;
    store.set({ throttle: value });
  });
  boost.addEventListener("input", () => {
    const value = Number(boost.value);
    document.getElementById("boostOut").textContent = `${value.toFixed(1)} psi`;
    store.set({ boostPsi: value });
  });
  ignition.addEventListener("input", () => {
    const value = Number(ignition.value);
    document.getElementById("ignitionOut").textContent = `${value}° BTDC`;
    store.set({ ignitionAdvanceDeg: value });
  });
  load.addEventListener("input", () => {
    const value = Number(load.value) / 100;
    document.getElementById("loadOut").textContent = `${Math.round(value * 100)}%`;
    store.set({ dynoLoad: value });
  });

  document.getElementById("startButton").addEventListener("click", () => startPhysics());
  document.getElementById("stopButton").addEventListener("click", () => stopPhysics());
  document.getElementById("repairButton").addEventListener("click", () => repairEngine());
  document.getElementById("dynoSweep").addEventListener("click", () => beginDynoSweep());
  document.getElementById("testClose").addEventListener("click", () => {
    document.getElementById("testSheet").classList.remove("open");
  });

  const crank = document.getElementById("crankButton");
  const crankDown = (event) => {
    event.prevent?.();
    starter = true;
    store.set({ starterEnabled: true, throttle: Math.max(store.spec.throttle, 0.12) });
    startPhysics();
  };
  const crankUp = () => {
    starter = false;
    store.set({ starterEnabled: false });
  };
  crank.addEventListener("pointerdown", crankDown);
  crank.addEventListener("pointerup", crankUp);
  crank.addEventListener("pointercancel", crankUp);
  crank.addEventListener("pointerleave", crankUp);

  document.getElementById("soundButton").addEventListener("click", async () => {
    try {
      const enabled = await sound.toggle();
      const button = document.getElementById("soundButton");
      button.textContent = enabled ? "Sound on" : "Sound off";
      button.setAttribute("aria-pressed", String(enabled));
    } catch (error) {
      showToast(error.message || "Sound is unavailable.", 4000);
    }
  });
}

bindTestControls();

function repairEngine() {
  stopPhysics();
  clearBrokenBanner();
  if (worker) worker.postMessage({ type: "reset" });
  if (localEngine) localEngine.reset();
  telemetry = null;
  hud.clearCurve();
  initPhysics(store.spec);
  showToast("Engine parts repaired.", 2600);
}

function beginDynoSweep() {
  dynoPoints = [];
  hud.clearCurve();
  dynoSweep = {
    startedAt: performance.now(),
    durationMs: 9000,
  };
  store.set({ throttle: 1, dynoLoad: 0.18 });
  startPhysics();
  showToast("Dyno sweep running.", 3000);
}

function collectSweepPoint(current) {
  if (!dynoSweep) return;
  const elapsed = performance.now() - dynoSweep.startedAt;
  const rpm = finiteNumber(current.rpm);
  const torque = finiteNumber(current.totalTorqueNm);
  const horsepower = finiteNumber(current.horsepower);
  if (elapsed < dynoSweep.durationMs) {
    const targetLoad = 0.18 + elapsed / dynoSweep.durationMs * 0.72;
    store.set({ dynoLoad: targetLoad });
    hud.addCurvePoint(rpm, torque, horsepower);
    dynoPoints.push({ rpm, torque, horsepower });
  } else {
    const finished = dynoSweep;
    dynoSweep = null;
    store.set({ dynoLoad: 0 });
    stopPhysics();
    downloadSweepCsv(dynoPoints);
    showToast(`Dyno sweep complete: ${dynoPoints.length} points`, 4000);
  }
}

function downloadSweepCsv(points) {
  if (!points.length) return;
  const csv = ["rpm,torque_nm,horsepower",
    ...points.map((point) => `${Math.round(point.rpm)},${point.torque.toFixed(2)},${point.horsepower.toFixed(2)}`),
  ].join("\n");
  downloadText("engine-forge-dyno.csv", csv, "text/csv");
}

function handleTestAction(action) {
  if (action === "start") startPhysics();
  else if (action === "stop") stopPhysics();
  else if (action === "repair") repairEngine();
  else if (action === "sweep") beginDynoSweep();
  else if (action === "sheet") {
    document.getElementById("testSheet").classList.add("open");
  }
}

function handleTopAction(action) {
  if (action === "presets") {
    openPresetMenu();
  } else if (action === "save") {
    const blob = exportSpec(store.spec);
    downloadText(`${slug(store.spec.familyName)}-${slug(store.spec.variantName)}.engineforge.json`, blob);
  } else if (action === "load") {
    document.getElementById("loadFile").click();
  } else if (action === "export") {
    document.getElementById("exportMenu").classList.remove("hidden");
  } else if (action === "menu") {
    document.getElementById("exportMenu").classList.toggle("hidden");
  }
}

function openPresetMenu() {
  const menu = document.getElementById("presetMenu");
  const list = document.getElementById("presetList");
  list.innerHTML = "";
  for (const preset of CATALOG.presets) {
    const layout = getLayout(preset.spec.layout);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset-card";
    button.innerHTML = `<strong>${preset.name}</strong><span>${layout.name} · ${preset.spec.cylinderCount} cylinder · ${preset.spec.aspiration.replace(/-/g, " ")}</span>`;
    button.addEventListener("click", () => {
      store.replace(preset.spec);
      menu.classList.add("hidden");
      showToast(`Loaded ${preset.name}`, 2600);
    });
    list.appendChild(button);
  }
  menu.classList.remove("hidden");
}

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => document.getElementById(button.dataset.close)?.classList.add("hidden"));
});

document.getElementById("loadFile").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const spec = importSpec(await file.text());
    store.replace(spec);
    showToast(`Loaded ${spec.familyName}`, 2600);
  } catch (error) {
    showToast(error.message || "Could not load engine.", 5000);
  } finally {
    event.target.value = "";
  }
});

document.getElementById("exportJson").addEventListener("click", () => {
  downloadText(`${slug(store.spec.familyName)}-${slug(store.spec.variantName)}.engineforge.json`, exportSpec(store.spec));
});

document.getElementById("exportGlb").addEventListener("click", () => {
  if (!garage?.engineRoot) {
    showToast("The engine assembly is unavailable.", 4000);
    return;
  }
  exportGLB(garage.engineRoot, `${slug(store.spec.familyName)}.glb`);
});

document.getElementById("exportStl").addEventListener("click", () => {
  if (!garage?.engineRoot) {
    showToast("The engine assembly is unavailable.", 4000);
    return;
  }
  exportSTL(garage.engineRoot, `${slug(store.spec.familyName)}.stl`);
});

document.getElementById("exportPng").addEventListener("click", () => {
  if (!garage) return;
  const data = garage.screenshot();
  const anchor = document.createElement("a");
  anchor.href = data;
  anchor.download = `${slug(store.spec.familyName)}-garage.png`;
  anchor.click();
});

document.getElementById("exportCsv").addEventListener("click", () => downloadSweepCsv(dynoPoints));

document.getElementById("partInspectorClose").addEventListener("click", () => {
  document.getElementById("partInspector").classList.add("hidden");
});
document.getElementById("framePart").addEventListener("click", () => garage?.frameSelectedPart());
document.getElementById("isolatePart").addEventListener("click", () => garage?.isolateSelectedPart());
document.getElementById("hidePart").addEventListener("click", () => garage?.hideSelectedPart());
document.getElementById("showAllParts").addEventListener("click", () => {
  garage?.showAllParts();
  document.getElementById("partInspector").classList.add("hidden");
});

document.getElementById("cutawayButton").addEventListener("click", (event) => {
  const active = event.currentTarget.getAttribute("aria-pressed") !== "true";
  event.currentTarget.setAttribute("aria-pressed", String(active));
  garage?.setCutaway(active);
});

document.getElementById("explodeButton").addEventListener("click", (event) => {
  const active = event.currentTarget.getAttribute("aria-pressed") !== "true";
  event.currentTarget.setAttribute("aria-pressed", String(active));
  garage?.setExploded(active);
});

document.getElementById("frameButton").addEventListener("click", () => {
  garage?.frameEngine(true);
  showToast("Engine framed.", 1800);
});

document.addEventListener("visibilitychange", () => {
  lastFrame = performance.now();
  if (document.hidden && running) {
    if (worker) worker.postMessage({ type: "pause" });
  } else if (!document.hidden && running) {
    if (worker) worker.postMessage({ type: "start" });
  }
});

function animationLoop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (!worker && localEngine) {
    localAccumulator += dt;
    while (localAccumulator >= 1 / 240) {
      const spec = store.spec;
      if (running) {
        telemetry = localEngine.step(1 / 240, {
          throttle: localEngine.rpm >= spec.revLimitRpm ? 0 : spec.throttle,
          dynamometerLoadNm: spec.dynoLoad * estimateDynoLoad(spec),
        });
        if (localEngine.rpm > spec.revLimitRpm) {
          localEngine.angularVelocityRadPerS = spec.revLimitRpm * Math.PI * 2 / 60;
        }
      } else if (!telemetry) {
        telemetry = localEngine.getTelemetry();
      }
      localAccumulator -= 1 / 240;
    }
    if (telemetry) {
      hud.update(telemetry);
      garage?.animate(telemetry, store.spec);
      sound.update(telemetry, store.spec);
      if (telemetry.brokenParts?.length) showBrokenPart(telemetry.brokenParts[0]);
      if (dynoSweep) collectSweepPoint(telemetry);
    }
  }
  garage?.render();
  requestAnimationFrame(animationLoop);
}
requestAnimationFrame(animationLoop);

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function slug(value) {
  return String(value || "engine")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "engine";
}
