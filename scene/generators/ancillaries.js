import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateAncillaries(spec, frame) {
  const group = new THREE.Group();
  group.name = "Front/rear assemblies";
  group.userData.assemblyRole = "ancillary";

  const steel = createPBRMaterial("steel-4130", "machined");
  const aluminum = createPBRMaterial("aluminum-a356", "cast");
  const rubber = new THREE.MeshStandardMaterial({
    color: 0x17191b,
    roughness: 0.88,
    metalness: 0.05,
  });

  const crankPulley = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.32, frame.bore * 0.32, frame.bore * 0.10, 28),
    aluminum,
  );
  crankPulley.rotation.x = Math.PI * 0.5;
  crankPulley.position.copy(frame.sockets.crankshaftFront).add(new THREE.Vector3(0, 0, -frame.bore * 0.07));
  crankPulley.name = "Crank pulley";
  crankPulley.userData.rotating = true;
  group.add(crankPulley);

  const pulleyPositions = [
    new THREE.Vector3(-frame.blockWidth * 0.28, frame.deckHeight * 0.55, frame.sockets.frontCover.z - frame.bore * 0.16),
    new THREE.Vector3(frame.blockWidth * 0.32, frame.deckHeight * 0.38, frame.sockets.frontCover.z - frame.bore * 0.16),
  ];

  const accessoryPulleys = [];
  for (let index = 0; index < pulleyPositions.length; index++) {
    const pulley = new THREE.Mesh(
      new THREE.CylinderGeometry(frame.bore * 0.15, frame.bore * 0.15, frame.bore * 0.08, 20),
      aluminum,
    );
    pulley.rotation.x = Math.PI * 0.5;
    pulley.position.copy(pulleyPositions[index]);
    pulley.name = index === 0 ? "Alternator pulley" : "Water pump pulley";
    pulley.userData.rotating = true;
    accessoryPulleys.push(pulley);
    group.add(pulley);
  }

  const beltShape = tubeRibbon(
    crankPulley.position,
    pulleyPositions[0],
    pulleyPositions[1],
    frame.bore * 0.018,
    rubber,
  );
  beltShape.name = "Accessory drive belt";
  group.add(beltShape);

  const alternator = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.16, frame.bore * 0.16, frame.bore * 0.32, 20),
    steel,
  );
  alternator.rotation.z = Math.PI * 0.5;
  alternator.position.set(pulleyPositions[0].x - frame.bore * 0.18, pulleyPositions[0].y - frame.bore * 0.12, pulleyPositions[0].z);
  alternator.name = "Alternator";
  group.add(alternator);

  const waterPump = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.14, frame.bore * 0.14, frame.bore * 0.24, 18),
    aluminum,
  );
  waterPump.rotation.x = Math.PI * 0.5;
  waterPump.position.copy(pulleyPositions[1]);
  waterPump.name = "Water pump";
  waterPump.userData.rotating = true;
  group.add(waterPump);

  const starter = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.14, frame.bore * 0.14, frame.bore * 0.48, 20),
    steel,
  );
  starter.rotation.z = Math.PI * 0.5;
  starter.position.set(-frame.blockWidth * 0.34, -frame.crankRadius * 0.42, frame.sockets.rearCoupling.z - frame.bore * 0.18);
  starter.name = "Starter motor";
  group.add(starter);

  const flywheel = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.46, frame.bore * 0.46, frame.bore * 0.095, 32),
    steel,
  );
  flywheel.rotation.x = Math.PI * 0.5;
  flywheel.position.copy(frame.sockets.rearCoupling);
  flywheel.name = "Flywheel";
  flywheel.userData.rotating = true;
  group.add(flywheel);

  const coupling = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.19, frame.bore * 0.19, frame.bore * 0.28, 24),
    aluminum,
  );
  coupling.rotation.x = Math.PI * 0.5;
  coupling.position.copy(frame.sockets.rearCoupling).add(new THREE.Vector3(0, 0, frame.bore * 0.22));
  coupling.name = "Dyno coupling";
  group.add(coupling);

  const fan = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.34, frame.bore * 0.34, frame.bore * 0.05, 24),
    aluminum,
  );
  fan.rotation.x = Math.PI * 0.5;
  fan.position.copy(pulleyPositions[1]).add(new THREE.Vector3(0, 0, -frame.bore * 0.14));
  fan.name = "Cooling fan";
  fan.userData.rotating = true;
  for (let bladeIndex = 0; bladeIndex < 6; bladeIndex++) {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(frame.bore * 0.12, frame.bore * 0.18, frame.bore * 0.018),
      aluminum,
    );
    blade.position.set(
      pulleyPositions[1].x + Math.cos(bladeIndex * Math.PI / 3) * frame.bore * 0.20,
      pulleyPositions[1].y + Math.sin(bladeIndex * Math.PI / 3) * frame.bore * 0.20,
      pulleyPositions[1].z - frame.bore * 0.16,
    );
    blade.rotation.z = bladeIndex * Math.PI / 3;
    blade.name = `Cooling fan blade ${bladeIndex + 1}`;
    group.add(blade);
  }
  group.add(fan);

  group.userData.rotating = [crankPulley, ...accessoryPulleys, waterPump, flywheel, fan];
  return group;
}

function tubeRibbon(start, ...rest) {
  const points = [start, rest[0], rest[1]];
  const radius = rest[2];
  const material = rest[3];
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 24, radius, 6, false),
    material,
  );
  tube.castShadow = true;
  tube.receiveShadow = true;
  return tube;
}
