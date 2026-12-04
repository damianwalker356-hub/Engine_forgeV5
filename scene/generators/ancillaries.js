import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateAncillaries(spec, frame) {
  const group = new THREE.Group();
  group.name = "Ancillaries";
  const steel = createPBRMaterial("steel-4130", "machined");
  const aluminium = createPBRMaterial("aluminum-a356", "cast");

  const crankPulley = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.38, frame.bore * 0.38, frame.bore * 0.12, 24),
    aluminium,
  );
  crankPulley.rotation.x = Math.PI * 0.5;
  crankPulley.position.set(-frame.pitch * spec.cylinderCount * 0.38, -frame.crankRadius * 0.32, frame.bore * 0.62);
  crankPulley.name = "Crank pulley";
  crankPulley.userData.rotating = true;
  group.add(crankPulley);

  const alternator = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.18, frame.bore * 0.18, frame.bore * 0.34, 20),
    steel,
  );
  alternator.position.set(-frame.pitch * spec.cylinderCount * 0.32, frame.bore * 0.72, frame.bore * 0.58);
  alternator.name = "Alternator";
  alternator.userData.rotating = true;
  group.add(alternator);

  const waterPump = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.16, frame.bore * 0.16, frame.bore * 0.28, 20),
    aluminium,
  );
  waterPump.position.set(frame.pitch * spec.cylinderCount * 0.32, frame.bore * 0.45, frame.bore * 0.64);
  waterPump.name = "Water pump";
  waterPump.userData.rotating = true;
  group.add(waterPump);

  const starter = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.16, frame.bore * 0.16, frame.bore * 0.50, 20),
    steel,
  );
  starter.rotation.z = Math.PI * 0.5;
  starter.position.set(-frame.pitch * spec.cylinderCount * 0.35, -frame.bore * 0.18, -frame.bore * 0.68);
  starter.name = "Starter motor";
  group.add(starter);

  const flywheel = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.44, frame.bore * 0.44, frame.bore * 0.12, 32),
    steel,
  );
  flywheel.rotation.x = Math.PI * 0.5;
  flywheel.position.set(frame.pitch * spec.cylinderCount * 0.42, -frame.crankRadius * 0.20, 0);
  flywheel.name = "Flywheel";
  flywheel.userData.rotating = true;
  group.add(flywheel);

  group.userData.rotating = [crankPulley, alternator, waterPump, flywheel];
  return group;
}
