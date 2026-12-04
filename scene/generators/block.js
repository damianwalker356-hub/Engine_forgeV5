import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateBlock(spec, frame) {
  const group = new THREE.Group();
  group.name = "Engine block";
  const blockMaterial = createPBRMaterial(spec.blockMaterial, "cast");
  const linerMaterial = createPBRMaterial(spec.linerMaterial, "machined");

  const crankcaseLength = Math.max(frame.pitch * spec.cylinderCount * 0.5, frame.bore * 2.2);
  const crankcase = new THREE.Mesh(
    new THREE.BoxGeometry(crankcaseLength, frame.bore * 1.12, frame.bore * 1.55),
    blockMaterial,
  );
  crankcase.position.set(0, -frame.crankRadius * 0.40, 0);
  crankcase.name = "Crankcase";
  group.add(crankcase);

  for (let bank = 0; bank < frame.bankCount; bank++) {
    const angle = frame.bankAngles[bank];
    const bankGroup = new THREE.Group();
    bankGroup.name = `Cylinder bank ${bank + 1}`;
    bankGroup.rotation.z = angle;

    const bankCount = frame.banks[bank].cylinderCount;
    for (let local = 0; local < bankCount; local++) {
      const x = (local - (bankCount - 1) * 0.5) * frame.pitch;
      const cylinder = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.58, frame.bore * 0.58, frame.deckHeight * 0.95, 24),
        bankMaterial(blockMaterial),
      );
      cylinder.position.set(x, frame.deckHeight * 0.43, 0);
      cylinder.name = `Block liner ${bank * bankCount + local + 1}`;
      bankGroup.add(cylinder);

      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.505, frame.bore * 0.505, frame.deckHeight * 0.90, 24, 1, true),
        linerMaterial,
      );
      liner.position.copy(cylinder.position);
      liner.name = `Liner ${bank * bankCount + local + 1}`;
      bankGroup.add(liner);
    }

    group.add(bankGroup);
  }

  const oilPan = new THREE.Mesh(
    new THREE.BoxGeometry(crankcaseLength * 0.82, frame.bore * 0.30, frame.bore * 1.25),
    spec.oilSystem === "dry"
      ? createPBRMaterial(spec.blockMaterial, "cast")
      : createPBRMaterial(spec.blockMaterial, "machined"),
  );
  oilPan.position.set(0, -frame.crankRadius - frame.bore * 0.20, 0);
  oilPan.name = spec.oilSystem === "dry" ? "Dry-sump pan" : "Wet-sump oil pan";
  group.add(oilPan);

  for (const side of [-1, 1]) {
    const boss = new THREE.Mesh(
      new THREE.BoxGeometry(frame.bore * 0.48, frame.bore * 0.28, frame.bore * 0.38),
      blockMaterial,
    );
    boss.position.set(side * crankcaseLength * 0.46, -frame.bore * 0.05, 0);
    boss.name = "Motor mount boss";
    group.add(boss);
  }

  group.userData.partRefs = { crankcase, oilPan };
  return group;
}

function bankMaterial(base) {
  return base.clone();
}
