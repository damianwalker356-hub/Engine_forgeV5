import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";
import { createSweptTube } from "../../modeling/core.js";

export function generateIntake(spec, frame) {
  const group = new THREE.Group();
  group.name = "Intake system";
  group.userData.assemblyRole = "intake";
  const intakeMaterial = createPBRMaterial(spec.blockMaterial, "machined");
  const sealMaterial = createPBRMaterial("steel-4130", "machined");

  if (spec.intakeType === "itb") {
    for (let bankIndex = 0; bankIndex < frame.bankCount; bankIndex++) {
      const bank = frame.banks[bankIndex];
      bank.intakePorts.forEach((port, localIndex) => {
        const globalIndex = bankIndex * Math.max(1, bank.cylinderCount) + localIndex;
        const portPoint = new THREE.Vector3().copy(port);
        const normal = new THREE.Vector3(bankIndex % 2 === 0 ? 0 : 0, 1, bankIndex % 2 === 0 ? -1 : 1).normalize();
        const stackHeight = frame.bore * (spec.aspiration === "na" ? 0.34 : 0.42);
        const stack = new THREE.Mesh(
          new THREE.CylinderGeometry(frame.bore * 0.135, frame.bore * 0.095, stackHeight, 20),
          intakeMaterial,
        );
        stack.position.copy(portPoint).add(normal.clone().multiplyScalar(frame.bore * 0.16));
        stack.rotation.x = bankIndex % 2 === 0 ? -0.20 : 0.20;
        stack.name = `Individual throttle stack ${globalIndex + 1}`;
        group.add(stack);

        const flange = new THREE.Mesh(
          new THREE.CylinderGeometry(frame.bore * 0.155, frame.bore * 0.155, frame.bore * 0.025, 20),
          sealMaterial,
        );
        flange.position.copy(portPoint);
        flange.rotation.x = Math.PI * 0.5;
        flange.name = `Throttle flange ${globalIndex + 1}`;
        group.add(flange);
      });
    }
  } else {
    const center = new THREE.Vector3(
      0,
      frame.deckHeight + frame.bore * 0.72,
      frame.bankCount > 1 ? 0 : -frame.bore * 0.48,
    );
    const plenumLength = frame.blockWidth * 0.92;
    const plenum = new THREE.Mesh(
      new THREE.CapsuleGeometry(frame.bore * 0.34, plenumLength, 8, 18),
      intakeMaterial,
    );
    plenum.rotation.z = Math.PI * 0.5;
    plenum.position.copy(center);
    plenum.name = frame.bankCount > 1 ? "Valley intake plenum" : "Inline intake plenum";
    group.add(plenum);

    if (frame.bankCount > 1) {
      const valleyMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x25282d,
        roughness: 0.38,
        metalness: 0.52,
        clearcoat: 0.16,
      });
      const valley = new THREE.Mesh(
        new THREE.BoxGeometry(frame.blockWidth * 0.68, frame.bore * 0.34, frame.bore * 0.62),
        valleyMaterial,
      );
      valley.position.set(
        0,
        frame.deckHeight + frame.bore * 0.66,
        0,
      );
      valley.name = "Cast valley intake manifold";
      valley.castShadow = true;
      valley.receiveShadow = true;
      group.add(valley);

      for (let bankIndex = 0; bankIndex < frame.bankCount; bankIndex++) {
        const bank = frame.banks[bankIndex];
        bank.intakePorts.forEach((port, localIndex) => {
          const portPoint = new THREE.Vector3().copy(port);
          const runnerTop = new THREE.Vector3(
            portPoint.x,
            frame.deckHeight + frame.bore * 0.52,
            bankIndex % 2 === 0 ? frame.bore * 0.22 : -frame.bore * 0.22,
          );
          const runner = tubeBetween(
            portPoint,
            runnerTop,
            frame.bore * 0.036,
            intakeMaterial,
            10,
          );
          runner.name = `Visible manifold runner ${bankIndex + 1}.${localIndex + 1}`;
          group.add(runner);
        });
      }
    }

    if (frame.bankCount > 1) {
      const throttleBody = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.22, frame.bore * 0.22, frame.bore * 0.20, 24),
        createPBRMaterial("aluminum-a356", "machined"),
      );
      throttleBody.rotation.x = Math.PI * 0.5;
      throttleBody.position.set(center.x + frame.blockWidth * 0.48, center.y, center.z);
      throttleBody.name = "Throttle body";
      group.add(throttleBody);

      const throttleInlet = tubeBetween(
        new THREE.Vector3(center.x + frame.blockWidth * 0.48, center.y, center.z - frame.bore * 0.34),
        throttleBody.position,
        frame.bore * 0.09,
        intakeMaterial,
        12,
      );
      throttleInlet.name = "Throttle inlet";
      group.add(throttleInlet);
    }

    for (let bankIndex = 0; bankIndex < frame.bankCount; bankIndex++) {
      const bank = frame.banks[bankIndex];
      bank.intakePorts.forEach((port, localIndex) => {
        const portPoint = new THREE.Vector3().copy(port);
        const runnerEnd = new THREE.Vector3(
          portPoint.x,
          portPoint.y + frame.bore * 0.24,
          frame.bankCount > 1
            ? (bankIndex % 2 === 0 ? -frame.bore * 0.24 : frame.bore * 0.24)
            : -frame.bore * 0.48,
        );
        const runner = tubeBetween(
          portPoint,
          runnerEnd,
          frame.bore * 0.038,
          intakeMaterial,
          10,
        );
        runner.name = `Intake runner ${bankIndex + 1}.${localIndex + 1}`;
        group.add(runner);

        const runnerJoint = tubeBetween(
          runnerEnd,
          center,
          frame.bore * 0.032,
          intakeMaterial,
          10,
        );
        runnerJoint.name = `Plenum branch ${bankIndex + 1}.${localIndex + 1}`;
        group.add(runnerJoint);
      });
    }
  }

  if (spec.aspiration !== "na") {
    const isTurbo = spec.aspiration.includes("turbo");
    const boostHousing = new THREE.Mesh(
      new THREE.TorusGeometry(frame.bore * (isTurbo ? 0.58 : 0.42), frame.bore * 0.18, 12, 28),
      createPBRMaterial("steel-4130", "cast"),
    );
    boostHousing.rotation.x = Math.PI * 0.5;
    boostHousing.position.set(
      frame.blockWidth * 0.42,
      frame.deckHeight * 0.42,
      frame.crankshaftLength * 0.42,
    );
    boostHousing.name = isTurbo ? "Turbo compressor housing" : "Supercharger housing";
    boostHousing.userData.assemblyRole = "intake";
    group.add(boostHousing);

    const chargePipe = tubeBetween(
      boostHousing.position,
      new THREE.Vector3(0, frame.deckHeight + frame.bore * 0.72, 0),
      frame.bore * 0.075,
      createPBRMaterial("steel-4130", "machined"),
      14,
    );
    chargePipe.name = "Charge pipe";
    group.add(chargePipe);

    if (isTurbo) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(spec.turboSizeMm / 1000 * 0.34, spec.turboSizeMm / 1000 * 0.34, spec.turboSizeMm / 1000 * 0.16, 24),
        createPBRMaterial("titanium", "polished"),
      );
      wheel.rotation.x = Math.PI * 0.5;
      wheel.position.copy(boostHousing.position);
      wheel.name = "Compressor wheel";
      wheel.userData.rotating = true;
      group.add(wheel);
    }
  }

  group.userData.assemblyRole = "intake";
  return group;
}

function tubeBetween(start, end, radius, material, radialSegments = 10) {
  const geometry = createSweptTube([start, end], radius, {
    tubularSegments: Math.max(12, radialSegments * 2),
    radialSegments,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
