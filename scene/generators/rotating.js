import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateRotatingAssembly(spec, frame) {
  const group = new THREE.Group();
  group.name = "Rotating assembly";
  const crankMaterial = createPBRMaterial(spec.crankMaterial, "machined");
  const pistonMaterial = createPBRMaterial(spec.pistonMaterial, "polished");
  const rodMaterial = createPBRMaterial(spec.rodMaterial, "machined");
  const pinMaterial = createPBRMaterial("titanium", "machined");

  const crankLength = Math.max(frame.pitch * spec.cylinderCount * 0.55, frame.bore * 2.2);
  const crankshaft = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.16, frame.bore * 0.16, crankLength, 24),
    crankMaterial,
  );
  crankshaft.rotation.x = Math.PI * 0.5;
  crankshaft.name = "Crankshaft";
  group.add(crankshaft);

  const crankGroup = new THREE.Group();
  crankGroup.name = "Crank throws";
  const throws = [];
  const pistons = [];
  const rods = [];
  const valves = [];

  for (let index = 0; index < spec.cylinderCount; index++) {
    const phase = index * (2 * Math.PI / Math.max(1, spec.cylinderCount));
    const throwMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(frame.bore * 0.13, frame.bore * 0.13, frame.bore * 0.24, 18),
      crankMaterial,
    );
    throwMesh.position.set(
      (index - (spec.cylinderCount - 1) * 0.5) * frame.pitch,
      frame.crankRadius * Math.cos(phase),
      frame.crankRadius * Math.sin(phase),
    );
    throwMesh.rotation.x = Math.PI * 0.5;
    throwMesh.userData.phase = phase;
    throwMesh.name = `Crank throw ${index + 1}`;
    crankGroup.add(throwMesh);
    throws.push(throwMesh);

    const bankIndex = resolveBankIndex(spec, index);
    const bankAngle = frame.bankAngles[bankIndex] || 0;
    const localIndex = localCylinderIndex(spec, frame, bankIndex, index);
    const x = (localIndex - (frame.banks[bankIndex].cylinderCount - 1) * 0.5) * frame.pitch;

    const pistonGroup = new THREE.Group();
    pistonGroup.name = `Piston assembly ${index + 1}`;
    pistonGroup.userData.bankIndex = bankIndex;
    pistonGroup.userData.cylinderIndex = index;
    pistonGroup.userData.bankAngle = bankAngle;
    pistonGroup.userData.baseX = x;

    const piston = new THREE.Mesh(
      new THREE.CylinderGeometry(frame.bore * 0.47, frame.bore * 0.47, frame.compressionHeight + frame.bore * 0.28, 28),
      pistonMaterial,
    );
    piston.rotation.z = bankAngle;
    piston.position.set(-Math.sin(bankAngle) * frame.deckHeight * 0.55 + x * Math.cos(bankAngle),
      Math.cos(bankAngle) * frame.deckHeight * 0.55 + x * Math.sin(bankAngle), 0);
    piston.name = `Piston ${index + 1}`;
    pistonGroup.add(piston);

    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(frame.bore * 0.075, frame.bore * 0.075, frame.bore * 0.88, 18),
      pinMaterial,
    );
    pin.rotation.z = bankAngle;
    pin.position.copy(piston.position);
    pin.name = `Wrist pin ${index + 1}`;
    pistonGroup.add(pin);

    const rod = new THREE.Mesh(
      new THREE.BoxGeometry(frame.bore * 0.24, frame.rod * 0.8, frame.bore * 0.20),
      rodMaterial,
    );
    rod.name = `Connecting rod ${index + 1}`;
    pistonGroup.add(rod);

    group.add(pistonGroup);
    pistons.push(piston);
    rods.push(rod);
  }

  group.add(crankGroup);
  group.userData.crankshaft = crankshaft;
  group.userData.crankGroup = crankGroup;
  group.userData.throws = throws;
  group.userData.pistons = pistons;
  group.userData.rods = rods;
  group.userData.valves = valves;
  return group;
}

function resolveBankIndex(spec, index) {
  if (spec.layout === "V" || spec.layout === "B" || spec.layout === "F" || spec.layout === "H" || spec.layout === "U") return index % 2;
  if (spec.layout === "W3" || spec.layout === "D") return index % 3;
  if (spec.layout === "W" || spec.layout === "X") return index % 4;
  return 0;
}

function localCylinderIndex(spec, frame, bankIndex, index) {
  if (frame.bankCount <= 1) return index;
  let count = 0;
  for (let candidate = 0; candidate < index; candidate++) {
    if (resolveBankIndex(spec, candidate) === bankIndex) count++;
  }
  return count;
}
