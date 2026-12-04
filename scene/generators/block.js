import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";
import { validateGeometry, hashGeometryParameters } from "../../modeling/core.js";

export function generateBlock(spec, frame) {
  void hashGeometryParameters({
    layout: spec.layout,
    cylinderCount: spec.cylinderCount,
    boreMm: spec.boreMm,
    strokeMm: spec.strokeMm,
    blockMaterial: spec.blockMaterial,
  });
  const group = new THREE.Group();
  group.name = "Complete crankcase and block";
  group.userData.assemblyRole = "block";

  const blockMaterial = createPBRMaterial(spec.blockMaterial, "cast");
  const linerMaterial = createPBRMaterial(spec.linerMaterial, "machined");
  const fastenerMaterial = createPBRMaterial("steel-4130", "machined");

  const crankcase = createExtrudedShell({
    length: frame.blockWidth,
    height: frame.bore * 1.05,
    depth: frame.blockDepth,
    bottomY: -frame.crankRadius - frame.bore * 0.12,
    topY: frame.bore * 0.42,
    chamfer: frame.bore * 0.10,
  }, blockMaterial);
  crankcase.name = "Continuous cast crankcase";
  crankcase.position.set(0, 0, 0);
  group.add(crankcase);

  const mainBearingZ = frame.sockets.crankshaft.center.z;
  const bearingCount = Math.max(3, Math.ceil(frame.cylinderCount / 2));
  for (let index = 0; index < bearingCount; index++) {
    const t = bearingCount === 1 ? 0 : index / (bearingCount - 1);
    const x = -frame.blockWidth * 0.40 + t * frame.blockWidth * 0.80;
    const bulkhead = new THREE.Mesh(
      new THREE.BoxGeometry(frame.bore * 0.055, frame.bore * 0.76, frame.blockDepth * 1.02),
      blockMaterial,
    );
    bulkhead.position.set(x, -frame.crankRadius * 0.10, mainBearingZ);
    bulkhead.name = `Main bearing bulkhead ${index + 1}`;
    group.add(bulkhead);

    const journal = new THREE.Mesh(
      new THREE.CylinderGeometry(frame.bore * 0.14, frame.bore * 0.14, frame.blockDepth * 1.08, 18),
      fastenerMaterial,
    );
    journal.rotation.x = Math.PI * 0.5;
    journal.position.set(x, 0, 0);
    journal.name = `Main journal ${index + 1}`;
    group.add(journal);
  }

  for (let bankIndex = 0; bankIndex < frame.bankCount; bankIndex++) {
    const bank = frame.banks[bankIndex];
    const bankCount = bank.cylinderCount;
    if (bankCount <= 0) continue;
    const bankGroup = new THREE.Group();
    bankGroup.name = `Coherent ${bankCount}-cylinder bank ${bankIndex + 1}`;
    bankGroup.userData.assemblyRole = "block";
    bankGroup.rotation.z = bank.angle;

    const bankLength = Math.max(
      frame.pitch * bankCount,
      frame.bore * 1.50,
    );
    const bankBody = createExtrudedShell({
      length: bankLength,
      height: frame.deckHeight - frame.bore * 0.20,
      depth: frame.blockDepth * (frame.bankCount > 1 ? 0.74 : 0.92),
      bottomY: frame.bore * 0.28,
      topY: frame.deckHeight,
      chamfer: frame.bore * 0.07,
    }, blockMaterial);
    bankBody.name = `Cast bank body ${bankIndex + 1}`;
    bankBody.position.z = frame.bankCount > 1 ? (bankIndex % 2 === 0 ? -frame.blockDepth * 0.16 : frame.blockDepth * 0.16) : 0;
    bankGroup.add(bankBody);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(bankLength + frame.bore * 0.10, frame.bore * 0.052, frame.blockDepth * (frame.bankCount > 1 ? 0.82 : 1.04)),
      blockMaterial,
    );
    deck.position.set(0, frame.deckHeight + frame.bore * 0.012, bankBody.position.z);
    deck.name = `Machined deck ${bankIndex + 1}`;
    bankGroup.add(deck);

    const gasketRail = new THREE.Mesh(
      new THREE.BoxGeometry(bankLength + frame.bore * 0.16, frame.bore * 0.018, frame.blockDepth * (frame.bankCount > 1 ? 0.76 : 0.98)),
      createPBRMaterial("steel-4130", "machined"),
    );
    gasketRail.position.set(0, frame.deckHeight + frame.bore * 0.048, bankBody.position.z);
    gasketRail.name = `Deck gasket rail ${bankIndex + 1}`;
    bankGroup.add(gasketRail);

    for (let localIndex = 0; localIndex < bankCount; localIndex++) {
      const x = bank.rowStart + localIndex * frame.pitch;
      const boreRing = new THREE.Mesh(
        new THREE.TorusGeometry(frame.bore * 0.49, frame.bore * 0.028, 8, 24),
        linerMaterial,
      );
      boreRing.rotation.x = Math.PI * 0.5;
      boreRing.position.set(x, frame.deckHeight + frame.bore * 0.070, bankBody.position.z);
      boreRing.name = `Cylinder opening ${bankIndex * bankCount + localIndex + 1}`;
      bankGroup.add(boreRing);

      const boreShadow = new THREE.Mesh(
        new THREE.CircleGeometry(frame.bore * 0.462, 24),
        createPBRMaterial("cast-iron", "machined"),
      );
      boreShadow.rotation.x = -Math.PI * 0.5;
      boreShadow.position.set(x, frame.deckHeight + frame.bore * 0.066, bankBody.position.z);
      boreShadow.name = `Cylinder bore ${bankIndex * bankCount + localIndex + 1}`;
      bankGroup.add(boreShadow);
    }

    const ribCount = Math.max(2, bankCount - 1);
    for (let rib = 0; rib < ribCount; rib++) {
      const t = ribCount === 1 ? 0.5 : rib / (ribCount - 1);
      const x = -bankLength * 0.42 + t * bankLength * 0.84;
      const ribMesh = new THREE.Mesh(
        new THREE.BoxGeometry(frame.bore * 0.025, frame.deckHeight * 0.38, frame.blockDepth * 0.82),
        blockMaterial,
      );
      ribMesh.position.set(x, frame.deckHeight * 0.32, bankBody.position.z);
      ribMesh.name = `Casting rib ${bankIndex + 1}.${rib + 1}`;
      bankGroup.add(ribMesh);
    }

    group.add(bankGroup);
  }

  const oilPan = createOilPan(frame, spec, blockMaterial);
  oilPan.name = spec.oilSystem === "dry" ? "Dry-sump pan" : "Wet-sump oil pan";
  oilPan.userData.assemblyRole = "block";
  group.add(oilPan);

  const timingCover = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.58, frame.bore * 0.58, frame.bore * 0.055, 32),
    createPBRMaterial("aluminum-a356", "cast"),
  );
  timingCover.rotation.x = Math.PI * 0.5;
  timingCover.position.copy(frame.sockets.frontCover);
  timingCover.name = "Front timing cover";
  group.add(timingCover);

  const timingHub = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.12, frame.bore * 0.12, frame.bore * 0.13, 20),
    fastenerMaterial,
  );
  timingHub.rotation.x = Math.PI * 0.5;
  timingHub.position.copy(frame.sockets.frontCover).add(new THREE.Vector3(0, 0, -frame.bore * 0.04));
  timingHub.name = "Front crank hub";
  group.add(timingHub);

  const bellhousing = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.82, frame.bore * 0.82, frame.bore * 0.10, 32, 1, true),
    blockMaterial,
  );
  bellhousing.rotation.x = Math.PI * 0.5;
  bellhousing.position.copy(frame.sockets.bellhousing);
  bellhousing.name = "Rear bellhousing flange";
  group.add(bellhousing);

  for (const [index, mount] of frame.sockets.standMounts.entries()) {
    const boss = new THREE.Mesh(
      new THREE.BoxGeometry(frame.bore * 0.30, frame.bore * 0.18, frame.bore * 0.38),
      blockMaterial,
    );
    boss.position.copy(mount);
    boss.name = `Engine mount boss ${index + 1}`;
    group.add(boss);
  }

  group.userData.partRefs = { crankcase, oilPan, timingCover, bellhousing };
  return group;
}

function createOilPan(frame, spec, material) {
  const group = new THREE.Group();
  const dry = spec.oilSystem === "dry";
  const width = frame.blockWidth * (dry ? 0.62 : 0.78);
  const depth = frame.blockDepth * (dry ? 0.72 : 1.04);
  const height = dry ? frame.bore * 0.16 : frame.bore * 0.32;
  const pan = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material,
  );
  pan.position.set(0, -frame.crankRadius - height * 0.50 - frame.bore * 0.04, 0);
  pan.name = dry ? "Dry-sump pan" : "Wet-sump pan";
  group.add(pan);

  if (dry) {
    for (const side of [-1, 1]) {
      const scavenge = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.045, frame.bore * 0.045, width * 0.32, 12),
        createPBRMaterial("steel-4130", "machined"),
      );
      scavenge.rotation.z = Math.PI * 0.5;
      scavenge.position.set(side * width * 0.26, pan.position.y - height * 0.18, depth * 0.28);
      scavenge.name = "Dry-sump scavenge line";
      group.add(scavenge);
    }
  }
  return group;
}

function createExtrudedShell(dimensions, material) {
  const { length, height, depth, bottomY, topY, chamfer } = dimensions;
  const left = -length * 0.5;
  const right = length * 0.5;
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
    bevelSize: Math.min(chamfer * 0.24, depth * 0.08),
    bevelThickness: Math.min(chamfer * 0.24, depth * 0.08),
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
