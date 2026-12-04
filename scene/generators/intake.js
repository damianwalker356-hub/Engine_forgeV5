import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateIntake(spec, frame) {
  const group = new THREE.Group();
  group.name = "Intake system";
  const intakeMaterial = createPBRMaterial(spec.blockMaterial, "machined");

  if (spec.intakeType === "itb") {
    for (let cylinder = 0; cylinder < spec.cylinderCount; cylinder++) {
      const bankIndex = cylinder < Math.ceil(spec.cylinderCount / frame.bankCount)
        ? cylinder % frame.bankCount
        : cylinder % frame.bankCount;
      const angle = frame.bankAngles[bankIndex] || 0;
      const local = Math.floor(cylinder / frame.bankCount);
      const x = (local - (frame.cylindersPerBank - 1) * 0.5) * frame.pitch;
      const stack = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.15, frame.bore * 0.12, frame.bore * 0.58, 20),
        intakeMaterial,
      );
      stack.position.set(
        -Math.sin(angle) * (frame.deckHeight + frame.bore * 0.48) + x * Math.cos(angle),
        Math.cos(angle) * (frame.deckHeight + frame.bore * 0.48) + x * Math.sin(angle),
        frame.bore * 0.28,
      );
      stack.rotation.z = angle;
      stack.name = `ITB stack ${cylinder + 1}`;
      group.add(stack);
    }
  } else {
    const plenumLength = Math.max(frame.pitch * spec.cylinderCount * 0.55, frame.bore * 2);
    const plenum = new THREE.Mesh(
      new THREE.CapsuleGeometry(frame.bore * 0.34, plenumLength, 6, 16),
      intakeMaterial,
    );
    plenum.rotation.z = Math.PI * 0.5;
    plenum.position.set(0, frame.deckHeight + frame.bore * 0.58, -frame.bore * 0.55);
    plenum.name = "Intake plenum";
    group.add(plenum);

    for (let cylinder = 0; cylinder < spec.cylinderCount; cylinder++) {
      const bankIndex = cylinder % frame.bankCount;
      const angle = frame.bankAngles[bankIndex] || 0;
      const local = Math.floor(cylinder / frame.bankCount);
      const x = (local - (frame.cylindersPerBank - 1) * 0.5) * frame.pitch;
      const runner = tubeBetween(
        new THREE.Vector3(
          -Math.sin(angle) * (frame.deckHeight + frame.bore * 0.12) + x * Math.cos(angle),
          Math.cos(angle) * (frame.deckHeight + frame.bore * 0.12) + x * Math.sin(angle),
          frame.bore * 0.25,
        ),
        new THREE.Vector3(
          -Math.sin(angle) * (frame.deckHeight + frame.bore * 0.58) + x * Math.cos(angle),
          Math.cos(angle) * (frame.deckHeight + frame.bore * 0.58) + x * Math.sin(angle),
          -frame.bore * 0.55,
        ),
        frame.bore * 0.035,
        intakeMaterial,
      );
      runner.name = `Intake runner ${cylinder + 1}`;
      group.add(runner);
    }
  }

  if (spec.aspiration !== "na") {
    const isTurbo = spec.aspiration.includes("turbo");
    const housingMaterial = createPBRMaterial("steel-4130", "cast");
    const housing = new THREE.Mesh(
      new THREE.TorusGeometry(frame.bore * (isTurbo ? 0.58 : 0.42), frame.bore * 0.18, 12, 28),
      housingMaterial,
    );
    housing.position.set(frame.pitch * spec.cylinderCount * 0.42, frame.headDeck * 0.42, frame.bore * 0.35);
    housing.rotation.x = Math.PI * 0.5;
    housing.name = isTurbo ? "Turbocharger housing" : "Supercharger housing";
    housing.userData.boostComponent = true;
    group.add(housing);

    if (isTurbo) {
      const turbine = new THREE.Mesh(
        new THREE.CylinderGeometry(spec.turboSizeMm / 1000 * 0.45, spec.turboSizeMm / 1000 * 0.45, spec.turboSizeMm / 1000 * 0.20, 24),
        createPBRMaterial("titanium", "polished"),
      );
      turbine.rotation.x = Math.PI * 0.5;
      turbine.position.copy(housing.position);
      turbine.name = "Turbo turbine/compressor wheel";
      turbine.userData.rotating = true;
      group.add(turbine);
    }
  }

  return group;
}

function tubeBetween(start, end, radius, material) {
  const distance = start.distanceTo(end);
  const midpoint = start.clone().add(end).multiplyScalar(0.5);
  const direction = end.clone().sub(start).normalize();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, distance, 12),
    material,
  );
  mesh.position.copy(midpoint);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  return mesh;
}
