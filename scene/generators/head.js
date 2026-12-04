import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";
import { validateGeometry } from "../../modeling/core.js";

export function generateHeads(spec, frame) {
  const group = new THREE.Group();
  group.name = "Cylinder heads";
  group.userData.assemblyRole = "head";

  const headMaterial = createPBRMaterial(spec.headMaterial, "machined");
  const coverMaterial = new THREE.MeshPhysicalMaterial({
    color: spec.valvetrain === "pushrod" ? 0x30343a : 0x25292f,
    roughness: 0.42,
    metalness: 0.48,
    clearcoat: 0.12,
    clearcoatRoughness: 0.32,
  });
  coverMaterial.name = "Painted valve cover";
  const aluminum = createPBRMaterial("aluminum-a356", "machined");
  const fastenerMaterial = createPBRMaterial("steel-4130", "machined");

  for (let bankIndex = 0; bankIndex < frame.bankCount; bankIndex++) {
    const bank = frame.banks[bankIndex];
    if (bank.cylinderCount <= 0) continue;
    const bankGroup = new THREE.Group();
    bankGroup.name = `Cylinder head bank ${bankIndex + 1}`;
    bankGroup.userData.assemblyRole = "head";
    bankGroup.rotation.z = bank.angle;

    const length = Math.max(bank.cylinderCount * frame.pitch, frame.bore * 1.5);
    const depth = frame.blockDepth * (frame.bankCount > 1 ? 0.78 : 0.98);
    const head = createExtrudedHead(length, depth, frame.deckHeight, frame.headDeckY, frame.bore, headMaterial);
    head.name = `Aligned head casting ${bankIndex + 1}`;
    bankGroup.add(head);

    const gasket = new THREE.Mesh(
      new THREE.BoxGeometry(length + frame.bore * 0.08, frame.bore * 0.018, depth * 0.94),
      createPBRMaterial("steel-4130", "machined"),
    );
    gasket.position.set(0, frame.deckHeight + frame.bore * 0.032, 0);
    gasket.name = `Head gasket ${bankIndex + 1}`;
    bankGroup.add(gasket);

    if (spec.valvetrain === "ohv" || spec.valvetrain === "flathead") {
      const cover = createCoverShape(
        length,
        depth,
        frame.headDeckY,
        frame.coverHeight,
        frame.bore,
        coverMaterial,
        "single",
      );
      cover.name = spec.valvetrain === "ohv" ? "Pushrod rocker cover" : "Flathead cover";
      bankGroup.add(cover);
      for (let ribIndex = 0; ribIndex < 5; ribIndex++) {
        const ribX = -length * 0.38 + (ribIndex / 4) * length * 0.76;
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(frame.bore * 0.025, frame.bore * 0.018, depth * 0.58),
          createPBRMaterial("aluminum-a356", "machined"),
        );
        rib.position.set(ribX, frame.headDeckY + frame.coverHeight + frame.bore * 0.018, 0);
        rib.name = `Valve-cover rib ${bankIndex + 1}.${ribIndex + 1}`;
        bankGroup.add(rib);
      }
    } else if (spec.valvetrain === "sohc") {
      const cover = createCoverShape(
        length,
        depth,
        frame.headDeckY,
        frame.coverHeight,
        frame.bore,
        coverMaterial,
        "single",
      );
      cover.name = "SOHC cam cover";
      bankGroup.add(cover);
      const camTower = new THREE.Mesh(
        new THREE.BoxGeometry(length * 0.96, frame.bore * 0.16, frame.bore * 0.12),
        aluminum,
      );
      camTower.position.set(0, frame.headDeckY + frame.coverHeight * 0.60, 0);
      camTower.name = "SOHC cam tower";
      bankGroup.add(camTower);
    } else {
      const coverWidth = depth * 0.42;
      for (const side of [-1, 1]) {
        const cover = createCoverShape(
          length,
          coverWidth,
          frame.headDeckY,
          frame.coverHeight,
          frame.bore,
          coverMaterial,
          "dohc",
        );
        cover.position.z = side * depth * 0.22;
        cover.name = side < 0 ? "Intake cam cover" : "Exhaust cam cover";
        bankGroup.add(cover);
      }
      for (const side of [-1, 1]) {
        const camTower = new THREE.Mesh(
          new THREE.BoxGeometry(length * 0.94, frame.bore * 0.13, frame.bore * 0.10),
          aluminum,
        );
        camTower.position.set(0, frame.headDeckY + frame.coverHeight * 0.62, side * depth * 0.22);
        camTower.name = side < 0 ? "Intake cam tower" : "Exhaust cam tower";
        bankGroup.add(camTower);
      }
    }

    const fastenerCount = Math.max(4, bank.cylinderCount * 2);
    for (let fastener = 0; fastener < fastenerCount; fastener++) {
      const t = fastenerCount === 1 ? 0.5 : fastener / (fastenerCount - 1);
      const x = -length * 0.42 + t * length * 0.84;
      for (const side of [-1, 1]) {
        const bolt = new THREE.Mesh(
          new THREE.CylinderGeometry(frame.bore * 0.018, frame.bore * 0.018, frame.bore * 0.055, 10),
          fastenerMaterial,
        );
        bolt.position.set(x, frame.headDeckY + frame.coverHeight + frame.bore * 0.024, side * depth * 0.42);
        bolt.name = `Head fastener ${bankIndex + 1}.${fastener + 1}`;
        bankGroup.add(bolt);
      }
    }

    for (let localIndex = 0; localIndex < bank.cylinderCount; localIndex++) {
      const x = bank.rowStart + localIndex * frame.pitch;
      for (let valveIndex = 0; valveIndex < spec.valvesPerCylinder; valveIndex++) {
        const intake = valveIndex % 2 === 0;
        const z = (valveIndex - (spec.valvesPerCylinder - 1) * 0.5) * depth * 0.15;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(frame.bore * 0.014, frame.bore * 0.014, frame.headHeight * 0.72, 10),
          createPBRMaterial(intake ? "steel-4130" : "titanium", "polished"),
        );
        stem.position.set(x, frame.headDeckY - frame.headHeight * 0.16, z);
        stem.name = `${intake ? "Intake" : "Exhaust"} valve stem ${localIndex + 1}.${valveIndex + 1}`;
        stem.userData.assemblyRole = "cutaway";
        stem.userData.valveKind = intake ? "intake" : "exhaust";
        stem.userData.cylinderIndex = bankIndex * bank.cylinderCount + localIndex;
        stem.userData.assembledPosition = stem.position.clone();
        bankGroup.add(stem);

        if (spec.ignition === "ci") continue;
        if (intake) continue;
        const coil = new THREE.Mesh(
          new THREE.CylinderGeometry(frame.bore * 0.035, frame.bore * 0.035, frame.bore * 0.12, 12),
          new THREE.MeshStandardMaterial({
            color: 0x1a1d21,
            roughness: 0.48,
            metalness: 0.32,
          }),
        );
        coil.position.set(x, frame.headDeckY + frame.coverHeight + frame.bore * 0.09, z);
        coil.name = `Ignition coil ${localIndex + 1}`;
        bankGroup.add(coil);
      }
    }

    group.add(bankGroup);
  }

  return group;
}

function createExtrudedHead(length, depth, bottomY, topY, bore, material) {
  const left = -length * 0.5;
  const right = length * 0.5;
  const chamfer = bore * 0.055;
  const shape = new THREE.Shape();
  shape.moveTo(left + chamfer, bottomY);
  shape.lineTo(right - chamfer, bottomY);
  shape.quadraticCurveTo(right, bottomY, right, bottomY + chamfer);
  shape.lineTo(right, topY - chamfer);
  shape.quadraticCurveTo(right, topY, right - chamfer, topY);
  shape.lineTo(left + chamfer, topY);
  shape.quadraticCurveTo(left, topY, left, topY - chamfer);
  shape.lineTo(left, bottomY + chamfer);
  shape.quadraticCurveTo(left, bottomY, left + chamfer, bottomY);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: chamfer * 0.16,
    bevelThickness: chamfer * 0.16,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -depth * 0.5);
  geometry.computeVertexNormals();
  validateGeometry(geometry);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createCoverShape(length, depth, bottomY, coverHeight, bore, material, variant) {
  const left = -length * 0.5;
  const right = length * 0.5;
  const centerY = bottomY + coverHeight * 0.5;
  const radius = Math.min(depth * 0.30, coverHeight * 0.46);
  const shape = new THREE.Shape();
  shape.moveTo(left + radius, bottomY);
  shape.lineTo(right - radius, bottomY);
  shape.quadraticCurveTo(right, bottomY, right, bottomY + radius);
  shape.lineTo(right, bottomY + coverHeight - radius);
  shape.quadraticCurveTo(right, bottomY + coverHeight, right - radius, bottomY + coverHeight);
  shape.lineTo(left + radius, bottomY + coverHeight);
  shape.quadraticCurveTo(left, bottomY + coverHeight, left, bottomY + coverHeight - radius);
  shape.lineTo(left, bottomY + radius);
  shape.quadraticCurveTo(left, bottomY, left + radius, bottomY);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: Math.min(bore * 0.018, radius * 0.12),
    bevelThickness: Math.min(bore * 0.018, radius * 0.12),
    curveSegments: 10,
  });
  geometry.translate(0, 0, -depth * 0.5);
  geometry.computeVertexNormals();
  validateGeometry(geometry);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.assemblyRole = "head";
  mesh.userData.coverVariant = variant;
  mesh.userData.assembledPosition = mesh.position.clone();
  return mesh;
}
