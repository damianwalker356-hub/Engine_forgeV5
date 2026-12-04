import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateHeads(spec, frame) {
  const group = new THREE.Group();
  group.name = "Cylinder heads";
  const headMaterial = createPBRMaterial(spec.headMaterial, "machined");
  const coverMaterial = createPBRMaterial(spec.blockMaterial, "cast");
  const valveMaterials = [
    createPBRMaterial("steel-4130", "polished"),
    createPBRMaterial("titanium", "polished"),
  ];

  for (let bank = 0; bank < frame.bankCount; bank++) {
    const angle = frame.bankAngles[bank];
    const bankGroup = new THREE.Group();
    bankGroup.name = `Cylinder head bank ${bank + 1}`;
    bankGroup.rotation.z = angle;

    const bankCount = frame.banks[bank].cylinderCount;
    const length = Math.max(frame.pitch * bankCount * 0.9, frame.bore * 1.4);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(length, frame.headHeight, frame.bore * 1.30),
      headMaterial,
    );
    head.position.set(0, frame.deckHeight + frame.headHeight * 0.5, 0);
    head.name = `Head ${bank + 1}`;
    bankGroup.add(head);

    if (spec.valvetrain !== "flathead") {
      const cover = new THREE.Mesh(
        new THREE.BoxGeometry(length * 0.94, frame.bore * 0.30, frame.bore * 0.70),
        coverMaterial,
      );
      cover.position.set(0, frame.headDeck + frame.bore * 0.12, 0);
      cover.name = spec.valvetrain === "ohv" ? "Rocker cover" : "Cam cover";
      bankGroup.add(cover);
    }

    for (let local = 0; local < bankCount; local++) {
      const x = (local - (bankCount - 1) * 0.5) * frame.pitch;
      for (let valve = 0; valve < spec.valvesPerCylinder; valve++) {
        const intake = valve % 2 === 0;
        const valveZ = (valve - (spec.valvesPerCylinder - 1) * 0.5) * frame.bore * 0.22;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(frame.bore * 0.018, frame.bore * 0.018, frame.bore * 0.38, 12),
          valveMaterials[intake ? 0 : 1],
        );
        stem.position.set(x, frame.headDeck - frame.bore * 0.10, valveZ);
        stem.name = `${intake ? "Intake" : "Exhaust"} valve stem`;
        stem.userData.kind = intake ? "intake" : "exhaust";
        stem.userData.cylinder = bank * bankCount + local;
        bankGroup.add(stem);
      }
    }

    group.add(bankGroup);
  }

  return group;
}
