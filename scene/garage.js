import * as THREE from "three";
import { OrbitControls } from "../vendor/three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "../vendor/three/examples/jsm/environments/RoomEnvironment.js";
import { createAssemblyFrame } from "./frame.js";
import { generateBlock } from "./generators/block.js";
import { generateHeads } from "./generators/head.js";
import { generateRotatingAssembly } from "./generators/rotating.js";
import { generateIntake } from "./generators/intake.js";
import { generateExhaust } from "./generators/exhaust.js";
import { generateAncillaries } from "./generators/ancillaries.js";
import { createPBRMaterial } from "./materials.js";

export class GarageScene {
  constructor(host, spec) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x15191f);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.002, 30);
    this.camera.position.set(1.35, 0.92, 2.25);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.target.set(0, 0.22, 0);
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 5.0;
    this.userInteracted = false;
    this.controls.addEventListener("start", () => { this.userInteracted = true; });
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.selectedObject = null;
    this.hiddenObjects = new Set();
    this.isolatedObjects = new Map();
    this.renderer.domElement.addEventListener("pointerdown", (event) => this.pickPart(event));

    this.engineRoot = new THREE.Group();
    this.engineRoot.name = "Engine assembly";
    this.scene.add(this.engineRoot);
    this.frame = null;
    this.rotating = null;
    this.originalSubassemblyTransforms = new Map();
    this.originalMaterialStates = new WeakMap();
    this.cutawayActive = false;
    this.explodedActive = false;
    this.tempVectorA = new THREE.Vector3();
    this.tempVectorB = new THREE.Vector3();
    this.upVector = new THREE.Vector3(0, 1, 0);

    this.buildEnvironment();
    this.build(spec);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  buildEnvironment() {
    const hemi = new THREE.HemisphereLight(0xddeaff, 0x2a2520, 1.55);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff3dc, 4.2);
    key.position.set(-2.8, 4.2, 3.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -2.4;
    key.shadow.camera.right = 2.4;
    key.shadow.camera.top = 2.0;
    key.shadow.camera.bottom = -2.0;
    key.shadow.bias = -0.00025;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xb9d7ff, 1.45);
    fill.position.set(3.2, 1.8, -2.5);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffe1ad, 1.05);
    rim.position.set(0.8, 3.8, -3.5);
    this.scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 6),
      new THREE.MeshStandardMaterial({
        color: 0x6f746f,
        roughness: 0.78,
        metalness: 0.05,
      }),
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.y = -0.78;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 3.8),
      new THREE.MeshStandardMaterial({
        color: 0x3a3f43,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    wall.position.set(0, 1.12, -2.65);
    wall.receiveShadow = true;
    this.scene.add(wall);

    const rearPanel = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.035, 1.8),
      new THREE.MeshStandardMaterial({
        color: 0x252a30,
        roughness: 0.58,
        metalness: 0.20,
      }),
    );
    rearPanel.position.set(0, -0.73, -1.45);
    rearPanel.receiveShadow = true;
    this.scene.add(rearPanel);

    this.buildStand();
  }

  buildStand() {
    const steel = createPBRMaterial("steel-4340", "machined");
    const stand = new THREE.Group();
    stand.name = "Engine stand";

    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.085, 0.12), steel);
    rail.position.set(0, -0.62, 0);
    stand.add(rail);

    for (const x of [-0.62, 0.62]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.58, 0.085), steel);
      leg.position.set(x, -0.39, 0);
      stand.add(leg);

      for (const z of [-0.26, 0.26]) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085, 0.085, 0.05, 18),
          new THREE.MeshStandardMaterial({ color: 0x16181b, roughness: 0.58, metalness: 0.12 }),
        );
        wheel.rotation.x = Math.PI * 0.5;
        wheel.position.set(x, -0.70, z);
        stand.add(wheel);
      }
    }
    this.scene.add(stand);

    this.dyno = new THREE.Group();
    this.dyno.name = "Dyno coupling";
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.58, 0.58),
      new THREE.MeshStandardMaterial({ color: 0x881f1c, roughness: 0.40, metalness: 0.64 }),
    );
    housing.position.set(0.0, -0.20, 1.12);
    this.dyno.add(housing);
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.42, 28),
      new THREE.MeshStandardMaterial({ color: 0xaeb3b5, roughness: 0.32, metalness: 0.82 }),
    );
    drum.rotation.x = Math.PI * 0.5;
    drum.position.set(0.0, -0.05, 0.78);
    drum.name = "Dyno drum";
    this.dyno.add(drum);
    this.dyno.userData.drum = drum;
    this.scene.add(this.dyno);

    this.coolingFan = new THREE.Group();
    this.coolingFan.name = "Cooling fan";
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.07, 16),
      steel,
    );
    hub.rotation.x = Math.PI * 0.5;
    this.coolingFan.add(hub);
    for (let bladeIndex = 0; bladeIndex < 7; bladeIndex++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.34, 0.012),
        new THREE.MeshStandardMaterial({ color: 0x596574, roughness: 0.36, metalness: 0.68 }),
      );
      blade.position.set(0, 0.22, 0);
      blade.rotation.z = bladeIndex * Math.PI * 2 / 7;
      this.coolingFan.add(blade);
    }
    this.coolingFan.position.set(-1.02, 0.48, -0.58);
    this.scene.add(this.coolingFan);
  }

  build(spec) {
    this.disposeEngine();
    this.originalSubassemblyTransforms.clear();
    this.originalMaterialStates = new WeakMap();
    this.cutawayActive = false;
    this.explodedActive = false;

    this.frame = createAssemblyFrame(spec);
    this.engineRoot = new THREE.Group();
    this.engineRoot.name = "Procedural engine assembly";
    this.engineRoot.position.set(0, 0.03, 0);

    const block = generateBlock(spec, this.frame);
    const heads = generateHeads(spec, this.frame);
    this.rotating = generateRotatingAssembly(spec, this.frame);
    const intake = generateIntake(spec, this.frame);
    const exhaust = generateExhaust(spec, this.frame);
    const ancillaries = generateAncillaries(spec, this.frame);

    for (const subassembly of [block, heads, this.rotating, intake, exhaust, ancillaries]) {
      subassembly.traverse((object) => {
        if (object.isMesh) {
          object.castShadow = true;
          object.receiveShadow = true;
        }
      });
      this.originalSubassemblyTransforms.set(subassembly, {
        position: subassembly.position.clone(),
        quaternion: subassembly.quaternion.clone(),
        scale: subassembly.scale.clone(),
      });
      this.engineRoot.add(subassembly);
    }

    this.scene.add(this.engineRoot);
    this.headGroup = heads;
    if (this.rotating) this.rotating.visible = false;
    this.frameEngine(true);
  }

  disposeEngine() {
    if (!this.engineRoot) return;
    this.scene.remove(this.engineRoot);
    this.engineRoot.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
      }
    });
  }

  frameEngine(resetOrbit = true) {
    if (!this.engineRoot) return;
    this.engineRoot.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(this.engineRoot);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const aspect = Math.max(0.1, this.camera.aspect);
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov * 0.5) * aspect);
    const verticalDistance = size.y / (2 * Math.tan(verticalFov * 0.5));
    const horizontalDistance = size.x / (2 * Math.tan(horizontalFov * 0.5));
    const depthDistance = size.z / (2 * Math.tan(verticalFov * 0.5));
    const distance = Math.max(verticalDistance, horizontalDistance, depthDistance) * 1.32;

    const direction = new THREE.Vector3(1.55, 0.92, 2.35).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(direction.multiplyScalar(Math.max(distance, size.length() * 1.15)));
    this.camera.near = Math.max(0.001, distance / 1000);
    this.camera.far = Math.max(30, distance * 20);
    this.camera.updateProjectionMatrix();
    this.controls.update();
    if (resetOrbit) this.userInteracted = false;
  }

  pickPart(event) {
    if (!this.engineRoot) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObject(this.engineRoot, true);
    const selected = intersections.find((intersection) =>
      intersection.object?.visible && intersection.object?.isMesh,
    )?.object;
    if (!selected) {
      this.clearSelectedPart();
      return;
    }
    this.selectedObject = selected;
    let assembly = selected;
    while (assembly.parent && assembly.parent !== this.engineRoot) assembly = assembly.parent;
    const name = selected.name || assembly.name || "Engine component";
    const bounds = boundsForMesh(selected);
    window.dispatchEvent(new CustomEvent("engineforge:part-selected", {
      detail: {
        name,
        assembly: assembly.name || "Engine assembly",
        bounds,
        object: selected,
      },
    }));
  }

  clearSelectedPart() {
    this.selectedObject = null;
  }

  frameSelectedPart() {
    if (!this.selectedObject) return;
    const box = new THREE.Box3().setFromObject(this.selectedObject);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const distance = Math.max(size.x, size.y, size.z) * 2.2 + 0.12;
    this.controls.target.copy(center);
    const direction = this.camera.position.clone().sub(this.controls.target).normalize();
    if (direction.lengthSq() < 0.1) direction.set(1, 0.7, 1).normalize();
    this.camera.position.copy(center).add(direction.multiplyScalar(distance));
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  isolateSelectedPart() {
    if (!this.selectedObject) return;
    let assembly = this.selectedObject;
    while (assembly.parent && assembly.parent !== this.engineRoot) assembly = assembly.parent;
    this.isolatedObjects.clear();
    this.engineRoot?.traverse((object) => {
      if (object === assembly) return;
      if (object.isObject3D) {
        this.isolatedObjects.set(object, object.visible);
        object.visible = false;
      }
    });
  }

  hideSelectedPart() {
    if (!this.selectedObject) return;
    this.hiddenObjects.add(this.selectedObject);
    this.selectedObject.visible = false;
  }

  showAllParts() {
    for (const [object, visible] of this.isolatedObjects) object.visible = visible;
    this.isolatedObjects.clear();
    for (const object of this.hiddenObjects) object.visible = true;
    this.hiddenObjects.clear();
  }

  setCutaway(active) {
    this.cutawayActive = Boolean(active);
    if (this.rotating) this.rotating.visible = this.cutawayActive;
    this.engineRoot?.traverse((object) => {
      if (!object.isMesh) return;
      const role = findAssemblyRole(object);
      if (!this.originalMaterialStates.has(object)) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        this.originalMaterialStates.set(object, materials.map((material) => ({
          transparent: material.transparent,
          opacity: material.opacity,
          depthWrite: material.depthWrite,
        })));
      }
      const original = this.originalMaterialStates.get(object);
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material, index) => {
        if (active) {
          const opacity = role === "block" ? 0.46
            : role === "head" ? 0.58
              : role === "intake" || role === "exhaust" ? 0.72
                : 1.0;
          material.transparent = opacity < 1;
          material.opacity = opacity;
          material.depthWrite = opacity >= 1;
        } else {
          const state = original[index];
          material.transparent = state.transparent;
          material.opacity = state.opacity;
          material.depthWrite = state.depthWrite;
        }
      });
    });
  }

  setExploded(active) {
    this.explodedActive = Boolean(active);
    for (const [subassembly, original] of this.originalSubassemblyTransforms) {
      subassembly.position.copy(original.position);
      subassembly.quaternion.copy(original.quaternion);
      subassembly.scale.copy(original.scale);
      if (active) {
        const role = subassembly.userData.assemblyRole;
        if (role === "head") subassembly.position.y += 0.13;
        if (role === "rotating") subassembly.position.y -= 0.10;
        if (role === "intake") subassembly.position.z -= 0.20;
        if (role === "exhaust") subassembly.position.z += 0.24;
        if (role === "ancillary") subassembly.position.z -= 0.28;
      }
    }
  }

  animate(telemetry, spec) {
    if (!this.engineRoot || !telemetry) return;
    const angle = telemetry.crankAngleRad || 0;
    if (this.rotating?.userData.crankshaft) this.rotating.userData.crankshaft.rotation.z = -angle;
    if (this.rotating?.userData.throws) {
      for (const crankThrow of this.rotating.userData.throws) crankThrow.rotation.z = -angle;
    }

    const cylinders = telemetry.cylinders || [];
    if (this.rotating?.userData.pistons) {
      for (let index = 0; index < this.rotating.userData.pistons.length; index++) {
        const piston = this.rotating.userData.pistons[index];
        const pistonAssembly = piston.parent;
        const cylinder = cylinders[index];
        const bankAngle = pistonAssembly?.userData.bankAngle || 0;
        const rowX = pistonAssembly?.userData.rowX || 0;
        const throwZ = piston.position.z;
        const theta = cylinder?.localCrankAngleRad ?? angle - index * 2 * Math.PI / Math.max(1, spec.cylinderCount);
        const distance = cylinder?.pistonDistanceFromCrankM
          ?? this.frame.crankRadius * Math.cos(theta)
            + Math.sqrt(Math.max(0, this.frame.rod * this.frame.rod - this.frame.crankRadius * this.frame.crankRadius * Math.sin(theta) ** 2));

        const pistonX = rowX - Math.sin(bankAngle) * distance;
        const pistonY = Math.cos(bankAngle) * distance;
        piston.position.set(pistonX, pistonY, throwZ);

        const pin = this.rotating.userData.pins[index];
        if (pin) pin.position.copy(piston.position);

        pistonAssembly.children.forEach((object) => {
          if (object.name?.startsWith("Piston ring")) {
            const ringIndex = Number(object.name.split(".")[1] || 1) - 1;
            object.position.set(pistonX, pistonY + (ringIndex - 1) * this.frame.bore * 0.055, throwZ);
          }
        });

        piston.material.emissive?.setHex(cylinder?.combustionIntensity > 0.02 ? 0x7d2200 : 0x000000);
        piston.material.emissiveIntensity = Math.min(4, (cylinder?.combustionIntensity || 0) * 4);

        const rod = this.rotating.userData.rods[index];
        if (rod) {
          const crankPin = new THREE.Vector3(
            rowX + this.frame.crankRadius * Math.sin(theta),
            this.frame.crankRadius * Math.cos(theta),
            throwZ,
          );
          const pistonPin = new THREE.Vector3(pistonX, pistonY, throwZ);
          const midpoint = crankPin.clone().add(pistonPin).multiplyScalar(0.5);
          const direction = pistonPin.clone().sub(crankPin);
          const actualLength = direction.length();
          rod.position.copy(midpoint);
          rod.quaternion.setFromUnitVectors(this.upVector, direction.normalize());
          rod.scale.set(1, Math.max(0.35, actualLength / (this.frame.rod * 0.88)), 1);
        }
      }
    }

    if (this.dyno?.userData.drum) this.dyno.userData.drum.rotation.z = -angle;
    for (const object of this.engineRoot?.getObjectsByProperty("userData.rotating", true) || []) {
      object.rotation.z += telemetry.rpm > 0 ? 0.002 + telemetry.rpm / 240000 : 0;
    }

    const vibration = telemetry.blockVibrationVector;
    if (vibration) {
      this.engineRoot.position.x = clamp(vibration.x * 0.0000007, -0.0025, 0.0025);
      this.engineRoot.position.y = 0.03 + clamp(vibration.y * 0.0000007, -0.0025, 0.0025);
      this.engineRoot.rotation.z = clamp(vibration.x * 0.0000015, -0.008, 0.008);
    }
  }

  render() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.userInteracted) this.frameEngine(false);
  }

  setQuality(quality) {
    const ratio = quality === "low" ? 1 : quality === "high" ? 2 : 1.5;
    this.renderer.setPixelRatio(Math.min(ratio, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = quality !== "low";
    this.resize();
  }

  screenshot() {
    this.render();
    return this.renderer.domElement.toDataURL("image/png");
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.disposeEngine();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function findAssemblyRole(object) {
  let current = object;
  while (current) {
    if (current.userData?.assemblyRole) return current.userData.assemblyRole;
    current = current.parent;
  }
  return "";
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function boundsForMesh(object) {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return "Bounding-box approximation unavailable";
  const size = box.getSize(new THREE.Vector3());
  const format = (value) => `${(value * 1000).toFixed(1)} mm`;
  return `${format(size.x)} × ${format(size.y)} × ${format(size.z)} (bbox)`;
}
