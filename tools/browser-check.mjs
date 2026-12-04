import { chromium } from "playwright";

const baseUrl = "http://127.0.0.1:4173";
const viewports = [
  { name: "desktop-1920", width: 1920, height: 1080 },
  { name: "laptop-1280", width: 1280, height: 720 },
  { name: "landscape-844", width: 844, height: 390 },
  { name: "phone-360", width: 360, height: 640 },
];

const browser = await chromium.launch({ headless: true });
const results = [];
let liveRpm = 0;
let memoryResult = null;
let inspectionResult = null;

for (const viewport of viewports) {
  const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
  const consoleMessages = [];
  const pageErrors = [];
  page.on("console", (message) => {
    if ((message.type() === "error" || message.type() === "warning") &&
        !message.text().includes("GL Driver Message")) {
      consoleMessages.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.waitForTimeout(1800);

  if (viewport.name === "desktop-1920") {
    await page.evaluate(async () => {
      const { CATALOG } = await import("/catalog.js");
      const preset = CATALOG.presets.find((entry) => entry.id === "v8");
      window.EngineForgeQA.store.replace(preset.spec);
    });
    await page.waitForTimeout(700);

    await page.evaluate(() => {
      window.EngineForgeQA.store.set({ throttle: 0.35 });
      window.EngineForgeQA.startPhysics();
    });
    await page.waitForTimeout(2200);

    const rpmText = await page.locator("#hudRpm").textContent();
    liveRpm = Number(rpmText.replace(/[^0-9]/g, ""));

    memoryResult = await page.evaluate(async () => {
      const qa = window.EngineForgeQA;
      if (!qa) return null;
      const measure = () => {
        const geometries = new Set();
        const materials = new Set();
        qa.garage.engineRoot?.traverse((object) => {
          if (object.geometry) geometries.add(object.geometry);
          if (object.material) {
            const list = Array.isArray(object.material) ? object.material : [object.material];
            list.forEach((material) => materials.add(material));
          }
        });
        return { geometries: geometries.size, materials: materials.size };
      };
      qa.store.set({ layout: "V", cylinderCount: 8, bankAngleDeg: 90 });
      await new Promise((resolve) => setTimeout(resolve, 180));
      const baseline = measure();
      for (let index = 0; index < 20; index++) {
        qa.store.set(index % 2
          ? { layout: "I", cylinderCount: 4, bankAngleDeg: 0 }
          : { layout: "V", cylinderCount: 8, bankAngleDeg: 90 });
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      qa.store.set({ layout: "V", cylinderCount: 8, bankAngleDeg: 90 });
      await new Promise((resolve) => setTimeout(resolve, 180));
      return { baseline, final: measure() };
    });

    inspectionResult = await page.evaluate(async () => {
      const garage = window.EngineForgeQA?.garage;
      if (!garage) return null;
      const snapshot = () => {
        const result = {};
        for (const [subassembly, transform] of garage.originalSubassemblyTransforms) {
          result[subassembly.name] = {
            position: [subassembly.position.x, subassembly.position.y, subassembly.position.z],
            quaternion: [subassembly.quaternion.x, subassembly.quaternion.y, subassembly.quaternion.z, subassembly.quaternion.w],
            scale: [subassembly.scale.x, subassembly.scale.y, subassembly.scale.z],
          };
        }
        return result;
      };
      const assembledBefore = snapshot();
      for (let index = 0; index < 10; index++) {
        garage.setCutaway(index % 2 === 0);
        garage.setExploded(index % 2 === 1);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      garage.setCutaway(false);
      garage.setExploded(false);
      const assembledAfter = snapshot();
      let finite = true;
      garage.engineRoot?.traverse((object) => {
        if (!object.isMesh || !object.geometry?.attributes?.position) return;
        const array = object.geometry.attributes.position.array;
        for (let i = 0; i < array.length; i++) {
          if (!Number.isFinite(array[i])) { finite = false; break; }
        }
      });
      const counts = {
        banks: garage.frame?.bankCount,
        cylinders: garage.frame?.cylinderCount,
        pistons: garage.rotating?.userData.pistons?.length,
      };
      return {
        finite,
        counts,
        exactRestoration: JSON.stringify(assembledBefore) === JSON.stringify(assembledAfter),
      };
    });
  }

  const geometry = await page.evaluate(() => ({
    bodyScrollWidth: document.documentElement.scrollWidth,
    bodyClientWidth: document.documentElement.clientWidth,
    bodyScrollHeight: document.documentElement.scrollHeight,
    bodyClientHeight: document.documentElement.clientHeight,
    scene: (() => {
      const rect = document.getElementById("sceneHost").getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
    })(),
    hub: (() => {
      const rect = document.getElementById("hub").getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
    })(),
  }));

  const screenshot = `/tmp/engine-forge-${viewport.name}.png`;
  await page.screenshot({ path: screenshot, fullPage: false });

  results.push({
    viewport: viewport.name,
    liveRpm: viewport.name === "desktop-1920" ? liveRpm : undefined,
    memory: viewport.name === "desktop-1920" ? memoryResult : undefined,
    inspection: viewport.name === "desktop-1920" ? inspectionResult : undefined,
    geometry,
    consoleMessages,
    pageErrors,
    screenshot,
  });
  await page.close();
}

await browser.close();

let failed = false;
for (const result of results) {
  const overflowX = result.geometry.bodyScrollWidth > result.geometry.bodyClientWidth;
  const overflowY = result.geometry.bodyScrollHeight > result.geometry.bodyClientHeight;
  if (result.memory &&
      (result.memory.final.geometries !== result.memory.baseline.geometries ||
       result.memory.final.materials !== result.memory.baseline.materials)) {
    failed = true;
  }
  if (result.inspection &&
      (!result.inspection.finite ||
       !result.inspection.exactRestoration ||
       result.inspection.counts.banks !== 2 ||
       result.inspection.counts.cylinders !== 8 ||
       result.inspection.counts.pistons !== 8)) {
    failed = true;
  }
  if (overflowX || overflowY || result.consoleMessages.length || result.pageErrors.length) failed = true;
  console.log(JSON.stringify({
    ...result,
    overflowX,
    overflowY,
  }));
}

if (failed) process.exitCode = 1;
