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
    await page.getByRole("button", { name: "Presets" }).click();
    await page.getByRole("button", { name: /Pushrod V8/ }).click();
    await page.waitForTimeout(700);

    for (const presetName of ["Inline-4 Street", "Flat-6 Sports", "Twin-Turbo V8", "V12 60°", "Radial-9", "Diesel Inline-4"]) {
      await page.getByRole("button", { name: "Presets" }).click();
      await page.getByRole("button", { name: new RegExp(presetName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
      await page.waitForTimeout(650);
      await page.screenshot({ path: `/tmp/engine-forge-preset-${presetName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`, fullPage: false });
    }

    await page.getByRole("button", { name: "Presets" }).click();
    await page.getByRole("button", { name: /Pushrod V8/ }).click();
    await page.waitForTimeout(700);

    await page.getByRole("button", { name: "Test", exact: true }).click();
    await page.getByRole("button", { name: /Test controls/ }).click();
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.locator("#throttle").evaluate((input) => {
      input.value = "35";
      input.dispatchEvent(new Event("input", { bubbles: true }));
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
  }

  if (viewport.name === "phone-360") {
    await page.getByRole("button", { name: "Test", exact: true }).click();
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
  if (result.viewport === "desktop-1920" && (!result.liveRpm || result.liveRpm < 100)) failed = true;
  if (result.memory &&
      (result.memory.final.geometries !== result.memory.baseline.geometries ||
       result.memory.final.materials !== result.memory.baseline.materials)) {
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
