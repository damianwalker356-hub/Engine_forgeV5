import * as THREE from "three";
import { OrbitControls } from "../vendor/three/examples/jsm/controls/OrbitControls.js";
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
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x101318);
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 20);
    this.camera.position.set(1.95, 1.15, 2.30);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 0.38, 0);
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 5.5;

    this.engineRoot = new THREE.Group();
    this.scene.add(this.engineRoot);
    this.frame = null;
    this.rotating = null;
    this.headGroup = null;
    this._tempVector = new THREE.Vector3();
    this._tempVectorB = new THREE.Vector3();
    this._tempQuat = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
    this._crankPin = new THREE.Vector3();

    this.buildEnvironment();
    this.build(spec);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  buildEnvironment() {
    const hemi = new THREE.HemisphereLight(0xcad8e8, 0x17120f, 1.7);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff4df, 3.2);
    key.position.set(-2.5, 4.5, 3.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -3;
    this.scene.add(key);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 5),
      new THREE.MeshStandardMaterial({ color: 0x77786f, roughness: 0.82, metalness: 0.05 }),
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.y = -0.78;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 4),
      new THREE.MeshStandardMaterial({ color: 0x8a7061, roughness: 0.92, metalness: 0 }),
    );
    wall.position.set(0, 1.2, -2.2);
    wall.receiveShadow = true;
    this.scene.add(wall);

    const brickGeometry = new THREE.BoxGeometry(0.24, 0.09, 0.025);
    const brickMaterial = new THREE.MeshStandardMaterial({ color: 0x9a7461, roughness: 0.85 });
    const brickCount = 132;
    const bricks = new THREE.InstancedMesh(brickGeometry, brickMaterial, brickCount);
    const matrix = new THREE.Matrix4();
    let brickIndex = 0;
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 11; col++) {
        const x = (col - 5) * 0.26 + (row % 2) * 0.13;
        const y = 0.15 + row * 0.105;
        matrix.makeTranslation(x, y, -2.17);
        bricks.setMatrixAt(brickIndex++, matrix);
      }
    }
    bricks.instanceMatrix.needsUpdate = true;
    this.scene.add(bricks);

    const hazard = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xe7b71b, roughness: 0.65 }),
    );
    hazard.rotation.x = -Math.PI * 0.5;
    hazard.position.set(0, -0.765, -0.1);
    this.scene.add(hazard);
    for (let i = -8; i < 8; i += 2) {
      const stripe = new THREE.Mesh(
        new THREE.PlaneGeometry(0.28, 0.18),
        new THREE.MeshBasicMaterial({ color: 0x171717 }),
      );
      stripe.rotation.x = -Math.PI * 0.5;
      stripe.rotation.z = -0.55;
      stripe.position.set(i * 0.36, -0.758, -0.1);
      this.scene.add(stripe);
    }

    const toolWall = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 1.15, 0.035),
      new THREE.MeshStandardMaterial({ color: 0x1d242b, roughness: 0.7, metalness: 0.18 }),
    );
    toolWall.position.set(-2.75, 1.05, -2.10);
    this.scene.add(toolWall);
    const pegGeometry = new THREE.SphereGeometry(0.018, 8, 6);
    const pegMaterial = new THREE.MeshStandardMaterial({ color: 0x59616b, metalness: 0.4, roughness: 0.4 });
    const pegCount = 150;
    const pegs = new THREE.InstancedMesh(pegGeometry, pegMaterial, pegCount);
    let pegIndex = 0;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 15; x++) {
        matrix.makeTranslation(-4.55 + x * 0.23, 0.62 + y * 0.10, -2.07);
        pegs.setMatrixAt(pegIndex++, matrix);
      }
    }
    pegs.instanceMatrix.needsUpdate = true;
    this.scene.add(pegs);

    this.buildStand();
  }

  buildStand() {
    const steel = createPBRMaterial("steel-4340", "machined");
    const stand = new THREE.Group();
    stand.name = "Engine stand";
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.10, 0.12), steel);
    rail.position.set(0, -0.63, 0);
    stand.add(rail);
    for (const x of [-0.82, 0.82]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.70, 0.10), steel);
      leg.position.set(x, -0.42, 0);
      stand.add(leg);
      for (const z of [-0.28, 0.28]) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.09, 0.05, 16),
          new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.55, metalness: 0.15 }),
        );
        wheel.rotation.x = Math.PI * 0.5;
        wheel.position.set(x, -0.73, z);
        stand.add(wheel);
      }
    }
    this.scene.add(stand);

    this.dyno = new THREE.Group();
    this.dyno.name = "Dyno unit";
    const dynoHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.70, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x9a1e1e, roughness: 0.42, metalness: 0.60 }),
    );
    dynoHousing.position.set(1.12, -0.20, 0);
    this.dyno.add(dynoHousing);
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.50, 24),
      new THREE.MeshStandardMaterial({ color: 0xb1b5b6, roughness: 0.34, metalness: 0.82 }),
    );
    drum.rotation.x = Math.PI * 0.5;
    drum.position.set(0.72, -0.05, 0);
    drum.name = "Dyno drum";
    this.dyno.add(drum);
    this.dyno.userData.drum = drum;
    this.scene.add(this.dyno);

    this.coolingFan = new THREE.Group();
    this.coolingFan.name = "Cooling fan";
    const fanHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.08, 16),
      steel,
    );
    fanHub.rotation.x = Math.PI * 0.5;
    this.coolingFan.add(fanHub);
    for (let blade = 0; blade < 7; blade++) {
      const fanBlade = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.42, 0.012),
        new THREE.MeshStandardMaterial({ color: 0x5f6a75, roughness: 0.38, metalness: 0.70 }),
      );
      fanBlade.position.set(0, 0.24, 0);
      fanBlade.rotation.z = blade * Math.PI * 2 / 7;
      this.coolingFan.add(fanBlade);
    }
    this.coolingFan.position.set(-1.25, 0.55, -0.65);
    this.scene.add(this.coolingFan);
  }

  build(spec) {
    this.disposeEngine();
    this.frame = createAssemblyFrame(spec);
    this.engineRoot = new THREE.Group();
    this.engineRoot.name = "Procedural engine assembly";
    this.engineRoot.scale.setScalar(3.2);

    const block = generateBlock(spec, this.frame);
    const heads = generateHeads(spec, this.frame);
    this.rotating = generateRotatingAssembly(spec, this.frame);
    const intake = generateIntake(spec, this.frame);
    const exhaust = generateExhaust(spec, this.frame);
    const ancillaries = generateAncillaries(spec, this.frame);

    block.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
    heads.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
    this.rotating.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
    intake.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
    exhaust.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
    ancillaries.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });

    this.engineRoot.add(block, heads, this.rotating, intake, exhaust, ancillaries);
    this.engineRoot.position.set(-0.25, 0.08, 0);
    this.scene.add(this.engineRoot);
    this.headGroup = heads;
  }

  disposeEngine() {
    if (!this.engineRoot) return;
    this.scene.remove(this.engineRoot);
    this.engineRoot.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }

  animate(telemetry, spec) {
    if (!this.engineRoot || !telemetry) return;
    const angle = telemetry.crankAngleRad || 0;
    if (this.rotating?.userData.crankshaft) this.rotating.userData.crankshaft.rotation.z = -angle;
    if (this.rotating?.userData.crankGroup) this.rotating.userData.crankGroup.rotation.z = -angle;

    const cylinders = telemetry.cylinders || [];
    if (this.rotating?.userData.pistons) {
      for (let index = 0; index < this.rotating.userData.pistons.length; index++) {
        const piston = this.rotating.userData.pistons[index];
        const cylinder = cylinders[index];
        const assembly = piston.parent;
        const bankAngle = assembly?.userData.bankAngle || 0;
        const baseX = assembly?.userData.baseX || 0;
        const distance = cylinder?.pistonDistanceFromCrankM
          ?? (this.frame.crankRadius * Math.cos(angle) + Math.sqrt(
            Math.max(0, this.frame.rod * this.frame.rod -
              this.frame.crankRadius * this.frame.crankRadius * Math.sin(angle) ** 2),
          ));
        const x = -Math.sin(bankAngle) * distance + baseX * Math.cos(bankAngle);
        const y = Math.cos(bankAngle) * distance + baseX * Math.sin(bankAngle);
        piston.position.set(x, y, 0);
        piston.material.emissive?.setHex(cylinder?.combustionIntensity > 0.02 ? 0x7d2200 : 0x000000);
        piston.material.emissiveIntensity = Math.min(4, (cylinder?.combustionIntensity || 0) * 4);

        const rod = this.rotating.userData.rods[index];
        if (rod) {
          const crankPhase = cylinder?.localCrankAngleRad ?? angle - index * 2 * Math.PI / Math.max(1, spec.cylinderCount);
          const crankX = this.frame.crankRadius * Math.sin(crankPhase);
          const crankY = this.frame.crankRadius * Math.cos(crankPhase);
          this._tempVector.set(crankX, crankY, 0);
          this._tempVectorB.set(x, y, 0);
          const middle = this._tempVector.clone().add(this._tempVectorB).multiplyScalar(0.5);
          rod.position.copy(middle);
          const direction = this._tempVectorB.sub(this._tempVector);
          rod.quaternion.setFromUnitVectors(this._up, direction.clone().normalize());
        }
      }
    }

    if (this.headGroup) {
      this.headGroup.traverse((object) => {
        if (!object.isMesh || !object.userData.kind || !object.userData.cylinder) return;
        const cylinder = cylinders[object.userData.cylinder];
        if (!cylinder) return;
        const lift = object.userData.kind === "intake"
          ? cylinder.intakeValveLiftM
          : cylinder.exhaustValveLiftM;
        object.position.y += 0;
      });
    }

    if (this.coolingFan) this.coolingFan.rotation.z += 0.025 + telemetry.rpm / 120000;
    if (this.dyno?.userData.drum) this.dyno.userData.drum.rotation.z = -angle;
    const vibration = telemetry.blockVibrationVector;
    if (vibration) {
      this.engineRoot.position.x = -0.25 + clamp(vibration.x * 0.0000008, -0.003, 0.003);
      this.engineRoot.position.y = 0.08 + clamp(vibration.y * 0.0000008, -0.003, 0.003);
      this.engineRoot.rotation.z = clamp(vibration.x * 0.000002, -0.01, 0.01);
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
  }

  setQuality(quality) {
    const pixelRatio = quality === "low" ? 1 : quality === "high" ? 2 : 1.5;
    this.renderer.setPixelRatio(Math.min(pixelRatio, window.devicePixelRatio || 1));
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

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
