import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateRotatingAssembly(spec, frame) {
  const group = new THREE.Group();
  group.name = "Crankshaft and reciprocating assembly";
  group.userData.assemblyRole = "rotating";

  const crankMaterial = createPBRMaterial(spec.crankMaterial, "machined");
  const pistonMaterial = createPBRMaterial(spec.pistonMaterial, "polished");
  const rodMaterial = createPBRMaterial(spec.rodMaterial, "machined");
  const pinMaterial = createPBRMaterial("titanium", "machined");
  const bearingMaterial = createPBRMaterial("steel-4130", "machined");

  const crankshaft = new THREE.Mesh(
    new THREE.CylinderGeometry(frame.bore * 0.115, frame.bore * 0.115, frame.crankshaftLength, 32),
    crankMaterial,
  );
  crankshaft.rotation.x = Math.PI * 0.5;
  crankshaft.position.copy(frame.sockets.crankshaft.center);
  crankshaft.name = "Crankshaft";
  crankshaft.userData.assemblyRole = "rotating";
  group.add(crankshaft);

  const mainBearingCount = Math.max(3, Math.ceil(spec.cylinderCount / 2));
  for (let index = 0; index < mainBearingCount; index++) {
    const t = mainBearingCount === 1 ? 0.5 : index / (mainBearingCount - 1);
    const z = -frame.crankshaftLength * 0.40 + t * frame.crankshaftLength * 0.80;
    const journal = new THREE.Mesh(
      new THREE.CylinderGeometry(frame.bore * 0.145, frame.bore * 0.145, frame.bore * 0.12, 24),
      bearingMaterial,
    );
    journal.rotation.x = Math.PI * 0.5;
    journal.position.set(0, 0, z);
    journal.name = `Main bearing journal ${index + 1}`;
    group.add(journal);
  }

  const throws = [];
  const pistons = [];
  const rods = [];
  const pins = [];
  const counterweights = [];

  let globalIndex = 0;
  for (let bankIndex = 0; bankIndex < frame.bankCount; bankIndex++) {
    const bank = frame.banks[bankIndex];
    const bankAngle = bank.angle;
    for (let localIndex = 0; localIndex < bank.cylinderCount; localIndex++, globalIndex++) {
      const rowX = bank.rowStart + localIndex * frame.pitch;
      const throwZ = -frame.crankshaftLength * 0.38 +
        (globalIndex / Math.max(1, spec.cylinderCount - 1)) * frame.crankshaftLength * 0.76;

      const crankThrow = new THREE.Group();
      crankThrow.name = `Crank throw ${globalIndex + 1}`;
      crankThrow.userData.assemblyRole = "rotating";
      crankThrow.position.set(0, 0, throwZ);

      const pinBoss = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.135, frame.bore * 0.135, frame.bore * 0.26, 20),
        crankMaterial,
      );
      pinBoss.rotation.x = Math.PI * 0.5;
      pinBoss.position.set(rowX * 0.50, frame.crankRadius * 0.20, 0);
      crankThrow.add(pinBoss);

      const counterweight = new THREE.Mesh(
        new THREE.BoxGeometry(frame.bore * 0.48, frame.bore * 0.34, frame.bore * 0.18),
        crankMaterial,
      );
      counterweight.position.set(rowX * 0.50 - frame.bore * 0.15, -frame.crankRadius * 0.24, 0);
      counterweight.rotation.z = 0.18;
      crankThrow.add(counterweight);
      counterweights.push(counterweight);

      const pistonAssembly = new THREE.Group();
      pistonAssembly.name = `Piston assembly ${globalIndex + 1}`;
      pistonAssembly.userData.assemblyRole = "rotating";
      pistonAssembly.userData.bankIndex = bankIndex;
      pistonAssembly.userData.localIndex = localIndex;
      pistonAssembly.userData.globalIndex = globalIndex;
      pistonAssembly.userData.bankAngle = bankAngle;
      pistonAssembly.userData.rowX = rowX;

      const piston = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.472, frame.bore * 0.472, frame.compressionHeight + frame.bore * 0.24, 32),
        pistonMaterial,
      );
      piston.position.set(
        rowX - Math.sin(bankAngle) * frame.deckHeight * 0.42,
        Math.cos(bankAngle) * frame.deckHeight * 0.42,
        throwZ,
      );
      piston.rotation.z = bankAngle;
      piston.name = `Piston ${globalIndex + 1}`;
      piston.userData.assemblyRole = "rotating";
      piston.userData.assembledPosition = piston.position.clone();
      pistonAssembly.add(piston);

      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(frame.bore * 0.070, frame.bore * 0.070, frame.bore * 0.82, 18),
        pinMaterial,
      );
      pin.rotation.z = Math.PI * 0.5;
      pin.position.copy(piston.position);
      pin.name = `Wrist pin ${globalIndex + 1}`;
      pistonAssembly.add(pin);

      const rod = new THREE.Mesh(
        createRodGeometry(frame.bore, frame.rod),
        rodMaterial,
      );
      rod.name = `Connecting rod ${globalIndex + 1}`;
      rod.userData.assemblyRole = "rotating";
      rod.userData.assembledPosition = new THREE.Vector3();
      pistonAssembly.add(rod);

      const ringCount = 3;
      for (let ringIndex = 0; ringIndex < ringCount; ringIndex++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(frame.bore * 0.474, frame.bore * 0.008, 6, 24),
          createPBRMaterial("steel-4130", "machined"),
        );
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(
          piston.position.x,
          piston.position.y + (ringIndex - 1) * frame.bore * 0.055,
          piston.position.z,
        );
        ring.name = `Piston ring ${globalIndex + 1}.${ringIndex + 1}`;
        pistonAssembly.add(ring);
      }

      pistons.push(piston);
      pins.push(pin);
      rods.push(rod);
      throws.push(crankThrow);
      group.add(crankThrow);
      group.add(pistonAssembly);
    }
  }

  group.userData.crankshaft = crankshaft;
  group.userData.throws = throws;
  group.userData.pistons = pistons;
  group.userData.pins = pins;
  group.userData.rods = rods;
  group.userData.counterweights = counterweights;
  return group;
}

function createRodGeometry(bore, rodLength) {
  const length = rodLength * 0.88;
  const width = bore * 0.24;
  const thickness = bore * 0.10;
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, -length * 0.5);
  shape.lineTo(width * 0.5, -length * 0.5);
  shape.lineTo(width * 0.34, length * 0.30);
  shape.quadraticCurveTo(width * 0.25, length * 0.46, 0, length * 0.50);
  shape.quadraticCurveTo(-width * 0.25, length * 0.46, -width * 0.34, length * 0.30);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: bore * 0.012,
    bevelThickness: bore * 0.012,
  });
  geometry.translate(0, 0, -thickness * 0.5);
  geometry.computeVertexNormals();
  return geometry;
}
