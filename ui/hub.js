import { CATALOG, getLayout, getMaterial } from "../catalog.js";

export class Hub {
  constructor(store) {
    this.store = store;
    this.activeTab = "block";
    this.categories = [
      { id: "block", name: "Block", columns: ["block", "materials"] },
      { id: "head", name: "Head", columns: ["head", "valves"] },
      { id: "bottom", name: "Bottom End", columns: ["bottom"] },
      { id: "top", name: "Top End", columns: ["top"] },
      { id: "aspiration", name: "Aspiration", columns: ["aspiration"] },
      { id: "fuel", name: "Fuel & Tune", columns: ["fuel"] },
      { id: "exhaust", name: "Exhaust", columns: ["exhaust"] },
      { id: "electric", name: "Electrification", columns: ["electric"] },
      { id: "test", name: "Test", columns: ["test"] },
    ];
  }

  bind() {
    this.renderTabs();
    this.render();
    document.getElementById("hubPrev").addEventListener("click", () => this.scrollColumns(-1));
    document.getElementById("hubNext").addEventListener("click", () => this.scrollColumns(1));
    document.getElementById("hubColumns").addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") this.scrollColumns(-1);
      if (event.key === "ArrowRight") this.scrollColumns(1);
    });
  }

  renderTabs() {
    const tabs = document.getElementById("hubTabs");
    tabs.innerHTML = "";
    for (const category of this.categories) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.category = category.id;
      button.textContent = category.name;
      button.classList.toggle("active", category.id === this.activeTab);
      button.addEventListener("click", () => this.selectTab(category.id));
      tabs.appendChild(button);
    }
  }

  selectTab(id) {
    this.activeTab = id;
    this.renderTabs();
    this.render();
  }

  scrollColumns(direction) {
    const columns = document.getElementById("hubColumns");
    const width = columns.clientWidth * 0.65;
    columns.scrollBy({ left: direction * width, behavior: "smooth" });
  }

  render() {
    const spec = this.store.spec;
    const category = this.categories.find((entry) => entry.id === this.activeTab) || this.categories[0];
    const host = document.getElementById("hubColumns");
    host.innerHTML = "";

    for (const columnId of category.columns) {
      const column = document.createElement("section");
      column.className = "hub-column";
      column.dataset.column = columnId;
      const header = document.createElement("header");
      header.className = "hub-column-header";
      header.textContent = this.columnTitle(columnId);
      column.appendChild(header);
      const options = document.createElement("div");
      options.className = "hub-options";

      if (columnId === "block") {
        this.layoutOptions(options, spec);
        this.cylinderOptions(options, spec);
        this.rangeField(options, "boreMm", "Bore", "mm", 20, 300, 0.5, spec);
        this.rangeField(options, "strokeMm", "Stroke", "mm", 20, 300, 0.5, spec);
        this.rangeField(options, "rodMm", "Rod length", "mm", 40, 600, 0.5, spec);
        this.rangeField(options, "bankAngleDeg", "Bank angle", "°", 0, 180, 1, spec);
      } else if (columnId === "materials") {
        this.materialField(options, "blockMaterial", "Block material", spec);
        this.materialField(options, "headMaterial", "Head material", spec);
        this.materialField(options, "linerMaterial", "Liner material", spec);
        this.materialField(options, "crankMaterial", "Crank material", spec);
      } else if (columnId === "head") {
        this.valvetrainOptions(options, spec);
        this.materialField(options, "headMaterial", "Head material", spec);
        this.rangeField(options, "compressionRatio", "Compression", ":1", 1.01, 30, 0.1, spec);
      } else if (columnId === "valves") {
        this.numberOptions(options, "valvesPerCylinder", "Valves/cylinder", [1, 2, 3, 4, 5, 6], spec);
        this.rangeField(options, "intakeValveDiameterMm", "Intake valves", "mm", 6, 100, 0.5, spec);
        this.rangeField(options, "exhaustValveDiameterMm", "Exhaust valves", "mm", 6, 95, 0.5, spec);
        this.rangeField(options, "camLiftMm", "Cam lift", "mm", 1, 30, 0.1, spec);
        this.rangeField(options, "camDurationDeg", "Duration", "°", 120, 360, 1, spec);
      } else if (columnId === "bottom") {
        this.materialField(options, "pistonMaterial", "Piston material", spec);
        this.materialField(options, "rodMaterial", "Rod material", spec);
        this.choiceField(options, "pistonType", "Piston type", ["cast", "hypereutectic", "forged", "billet"], spec);
        this.choiceField(options, "crankType", "Crank type", ["cast", "forged", "billet", "cross-plane", "flat-plane"], spec);
        this.choiceField(options, "balanceShaft", "Balance shafts", ["none", "single", "twin"], spec);
      } else if (columnId === "top") {
        this.choiceField(options, "vvt", "VVT/VVL", ["none", "intake", "dual", "active-lift"], spec);
        this.rangeField(options, "lsaDeg", "Lobe separation", "°", 80, 140, 0.5, spec);
        this.rangeField(options, "revLimitRpm", "Redline", "rpm", 500, 30000, 100, spec);
      } else if (columnId === "aspiration") {
        this.aspirationOptions(options, spec);
        this.choiceField(options, "intakeType", "Intake", ["plenum", "itb", "velocity-stack"], spec);
        this.rangeField(options, "runnerLengthMm", "Runner length", "mm", 50, 1000, 5, spec);
        this.choiceField(options, "intercooler", "Intercooler", CATALOG.intercoolers.map((entry) => entry.id), spec);
        this.rangeField(options, "boostPsi", "Boost target", "psi", 0, 200, 0.5, spec);
        this.rangeField(options, "turboSizeMm", "Turbo size", "mm", 30, 180, 1, spec);
      } else if (columnId === "fuel") {
        this.fuelOptions(options, spec);
        this.choiceField(options, "injection", "Induction", ["port", "direct", "dual-injection", "carburetor"], spec);
        this.rangeField(options, "afr", "Target AFR", ":1", 6, 40, 0.1, spec);
        this.rangeField(options, "ignitionAdvanceDeg", "Timing", "° BTDC", 0, 60, 1, spec);
      } else if (columnId === "exhaust") {
        this.choiceField(options, "headerType", "Header", CATALOG.headers.map((entry) => entry.id), spec);
        this.choiceField(options, "collector", "Collector", ["4-1", "4-2-1", "tri-y", "log"], spec);
        this.choiceField(options, "exhaustType", "Exhaust", ["single", "dual", "open-headers"], spec);
        this.rangeField(options, "primaryLengthMm", "Primary length", "mm", 80, 1500, 5, spec);
        this.rangeField(options, "primaryDiameterMm", "Primary diameter", "mm", 10, 120, 0.5, spec);
        this.choiceField(options, "coolingCapacity", "Cooling", CATALOG.coolingSystems.map((entry) => entry.id), spec);
        this.choiceField(options, "oilSystem", "Oil system", ["wet", "dry"], spec);
      } else if (columnId === "electric") {
        this.choiceField(options, "hybridType", "Electric mode", CATALOG.hybridTypes.map((entry) => entry.id), spec);
        this.rangeField(options, "motorKw", "Motor power", "kW", 0, 1500, 10, spec);
        this.rangeField(options, "batteryKwh", "Battery", "kWh", 0, 250, 1, spec);
      } else if (columnId === "test") {
        this.testOptions(options);
      }

      column.appendChild(options);
      host.appendChild(column);
    }
  }

  columnTitle(id) {
    return {
      block: "Engine Block",
      materials: "Block & Head",
      head: "Cylinder Head",
      valves: "Head & Valves",
      bottom: "Bottom End",
      top: "Top End",
      aspiration: "Aspiration",
      fuel: "Fuel & Tune",
      exhaust: "Exhaust / Cooling / Oil",
      electric: "Electrification",
      test: "Test Bench",
    }[id] || id;
  }

  layoutOptions(host, spec) {
    const label = this.optionLabel("Layout");
    host.appendChild(label);
    for (const layout of CATALOG.layouts) {
      const button = this.optionButton(layout.name, layout.shortName, spec.layout === layout.id);
      button.addEventListener("click", () => {
        const next = { layout: layout.id, bankAngleDeg: layout.defaultBankAngle };
        if (!layout.cylinderCounts.includes(spec.cylinderCount)) next.cylinderCount = layout.defaultCylinders;
        this.store.set(next);
      });
      host.appendChild(button);
    }
  }

  cylinderOptions(host, spec) {
    const layout = getLayout(spec.layout);
    host.appendChild(this.optionLabel("Cylinder count"));
    for (const count of layout.cylinderCounts) {
      const button = this.optionButton(String(count), `${count}`, spec.cylinderCount === count);
      button.addEventListener("click", () => this.store.set({ cylinderCount: count }));
      host.appendChild(button);
    }
  }

  valvetrainOptions(host, spec) {
    host.appendChild(this.optionLabel("Valvetrain"));
    for (const entry of CATALOG.valvetrains) {
      const button = this.optionButton(entry.name, entry.camshafts ? `${entry.camshafts} cam` : "No cam", spec.valvetrain === entry.id);
      button.addEventListener("click", () => this.store.set({ valvetrain: entry.id }));
      host.appendChild(button);
    }
  }

  aspirationOptions(host, spec) {
    host.appendChild(this.optionLabel("Aspiration"));
    for (const entry of CATALOG.aspirations) {
      const button = this.optionButton(entry.name, entry.boostAllowed ? "Boost" : "NA", spec.aspiration === entry.id);
      button.addEventListener("click", () => this.store.set({
        aspiration: entry.id,
        boostPsi: entry.boostAllowed && spec.boostPsi === 0 ? 8 : entry.boostAllowed ? spec.boostPsi : 0,
      }));
      host.appendChild(button);
    }
  }

  fuelOptions(host, spec) {
    host.appendChild(this.optionLabel("Fuel"));
    for (const fuel of CATALOG.fuels) {
      const octane = fuel.octane ? `${fuel.octane} oct` : `${fuel.cetane || ""} cet`;
      const button = this.optionButton(fuel.name, octane, spec.fuel === fuel.id);
      button.addEventListener("click", () => this.store.set({
        fuel: fuel.id,
        octaneOverride: fuel.octane || fuel.cetane || 95,
      }));
      host.appendChild(button);
    }
  }

  testOptions(host) {
    const controls = [
      ["start", "Start / Stop", "Crank and run"],
      ["sweep", "Dyno sweep", "Torque + power curve"],
      ["repair", "Repair", "Reset broken parts"],
      ["sheet", "Test controls", "Open live controls"],
    ];
    for (const [action, name, stat] of controls) {
      const button = this.optionButton(name, stat, false);
      button.addEventListener("click", () => window.dispatchEvent(
        new CustomEvent("engineforge:test", { detail: { action } }),
      ));
      host.appendChild(button);
    }
  }

  rangeField(host, key, label, unit, min, max, step, spec) {
    const field = document.createElement("label");
    field.className = "hub-field";
    const title = document.createElement("span");
    const output = document.createElement("output");
    output.text = "";
    output.textContent = `${formatNumber(spec[key])} ${unit}`;
    title.append(document.createTextNode(label));
    title.appendChild(output);
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(spec[key]);
    input.setAttribute("aria-label", `${label} in ${unit}`);
    input.addEventListener("input", () => {
      const value = clamp(finiteNumber(input.value, spec[key]), min, max);
      output.textContent = `${formatNumber(value)} ${unit}`;
      this.store.set({ [key]: value });
    });
    field.append(title, input);
    host.appendChild(field);
  }

  choiceField(host, key, label, choices, spec) {
    host.appendChild(this.optionLabel(label));
    for (const choice of choices) {
      const button = this.optionButton(formatChoice(choice), "", spec[key] === choice);
      button.addEventListener("click", () => this.store.set({ [key]: choice }));
      host.appendChild(button);
    }
  }

  numberOptions(host, key, label, choices, spec) {
    host.appendChild(this.optionLabel(label));
    for (const choice of choices) {
      const button = this.optionButton(String(choice), `${choice}`, spec[key] === choice);
      button.addEventListener("click", () => this.store.set({ [key]: choice }));
      host.appendChild(button);
    }
  }

  materialField(host, key, label, spec) {
    host.appendChild(this.optionLabel(label));
    for (const material of CATALOG.materials) {
      const button = this.optionButton(
        material.name,
        `${material.yieldMPa} MPa`,
        spec[key] === material.id,
      );
      button.addEventListener("click", () => this.store.set({ [key]: material.id }));
      host.appendChild(button);
    }
  }

  optionLabel(text) {
    const label = document.createElement("div");
    label.className = "hub-option-stat";
    label.style.gridColumn = "1 / -1";
    label.style.padding = "5px 4px";
    label.textContent = text;
    return label;
  }

  optionButton(name, stat, selected) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `hub-option${selected ? " selected" : ""}`;
    const label = document.createElement("span");
    label.textContent = name;
    const detail = document.createElement("span");
    detail.className = "hub-option-stat";
    detail.textContent = stat;
    button.append(label, detail);
    return button;
  }

  sync() {
    this.render();
  }
}

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatNumber(value) {
  return Math.abs(value - Math.round(value)) < 0.049 ? String(Math.round(value)) : Number(value).toFixed(1);
}

function formatChoice(value) {
  return String(value).replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
