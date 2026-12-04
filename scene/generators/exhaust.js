import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";
import { createSweptTube } from "../../modeling/core.js";

export function generateExhaust(spec, frame) {
  const group = new THREE.Group();
  group.name = "Exhaust system";
  group.userData.assemblyRole = "exhaust";
  const headerMaterial = createPBRMaterial("steel-4130", "machined");
  const primaryRadius = clamp(spec.primaryDiameterMm / 1000 * 0.5, frame.bore * 0.035, frame.bore * 0.17);

  const collectors = [];
  for (let bankIndex = 0; bankIndex < frame.bankCount; bankIndex++) {
    const bank = frame.banks[bankIndex];
    const bankPrimaries = [];
    bank.exhaustPorts.forEach((port, localIndex) => {
      const globalIndex = bankIndex * Math.max(1, bank.cylinderCount) + localIndex;
      const portPoint = new THREE.Vector3().copy(port);
      const outward = new THREE.Vector3(
        portPoint.x + (bankIndex % 2 === 0 ? frame.bore * 0.38 : -frame.bore * 0.38),
        portPoint.y - frame.bore * 0.18,
        portPoint.z + frame.bore * (bankIndex % 2 === 0 ? 0.42 : -0.42),
      );
      const collectorPoint = new THREE.Vector3(
        outward.x * 0.46,
        -frame.bore * 0.32,
        outward.z + (bankIndex % 2 === 0 ? frame.bore * 0.60 : -frame.bore * 0.60),
      );
      const curve = new THREE.CatmullRomCurve3([
        portPoint,
        outward,
        collectorPoint,
      ]);
      const primary = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 16, primaryRadius, 10, false),
        headerMaterial,
      );
      primary.name = `Header primary ${globalIndex + 1}`;
      primary.userData.assemblyRole = "exhaust";
      bankPrimaries.push(primary);
      group.add(primary);
    });
    collectors.push(bankPrimaries);
  }

  const largestBank = Math.max(1, ...frame.cylindersPerBank);
  const collectorRadius = primaryRadius * clamp(largestBank * 0.28 + 1.15, 1.6, 2.8);
  const collector = new THREE.Mesh(
    new THREE.CylinderGeometry(collectorRadius, collectorRadius, frame.blockWidth * 0.56, 18),
    headerMaterial,
  );
  collector.rotation.z = Math.PI * 0.5;
  collector.position.set(0, -frame.bore * 0.36, frame.bore * 0.32);
  collector.name = spec.headerType === "4-2-1" ? "Four-two-one collector" : "Header collector";
  group.add(collector);

  const downpipe = tubeFromTo(
    new THREE.Vector3(0, -frame.bore * 0.36, frame.bore * 0.32),
    new THREE.Vector3(frame.blockWidth * 0.40, -frame.bore * 0.62, frame.crankshaftLength * 0.40),
    collectorRadius * 0.82,
    headerMaterial,
  );
  downpipe.name = "Downpipe";
  group.add(downpipe);

  if (spec.aspiration.includes("turbo")) {
    const turbine = new THREE.Mesh(
      new THREE.TorusGeometry(frame.bore * 0.44, frame.bore * 0.16, 12, 28),
      createPBRMaterial("titanium", "cast"),
    );
    turbine.rotation.x = Math.PI * 0.5;
    turbine.position.set(frame.blockWidth * 0.46, frame.deckHeight * 0.28, frame.crankshaftLength * 0.42);
    turbine.name = "Turbo turbine housing";
    group.add(turbine);

    const turbineFeed = tubeFromTo(
      collector.position,
      turbine.position,
      collectorRadius,
      headerMaterial,
    );
    turbineFeed.name = "Turbine feed";
    group.add(turbineFeed);
  }

  group.userData.collectors = collectors;
  return group;
}

function tubeFromTo(start, end, radius, material) {
  const geometry = createSweptTube([start, end], radius, {
    tubularSegments: 20,
    radialSegments: 14,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
