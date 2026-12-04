import * as THREE from "three";
import { createPBRMaterial } from "../materials.js";

export function generateExhaust(spec, frame) {
  const group = new THREE.Group();
  group.name = "Exhaust system";
  const material = createPBRMaterial("steel-4130", "cast");
  const radius = Math.max(0.012, spec.primaryDiameterMm / 1000 * 0.5);
  const primaries = [];

  for (let cylinder = 0; cylinder < spec.cylinderCount; cylinder++) {
    const bankIndex = cylinder % frame.bankCount;
    const angle = frame.bankAngles[bankIndex] || 0;
    const local = Math.floor(cylinder / frame.bankCount);
    const x = (local - (frame.cylindersPerBank - 1) * 0.5) * frame.pitch;
    const start = new THREE.Vector3(
      -Math.sin(angle) * frame.deckHeight + x * Math.cos(angle) + frame.bore * 0.42,
      Math.cos(angle) * frame.deckHeight + x * Math.sin(angle),
      frame.bore * 0.28,
    );
    const collectorX = frame.pitch * spec.cylinderCount * 0.42;
    const collectorY = -frame.bore * 0.15;
    const curve = new THREE.CatmullRomCurve3([
      start,
      new THREE.Vector3(start.x, collectorY - frame.bore * 0.18, frame.bore * (0.45 + cylinder * 0.012)),
      new THREE.Vector3(collectorX - frame.bore * (0.6 + cylinder * 0.018), collectorY, frame.bore * 0.75),
    ]);
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, radius, 10, false), material);
    pipe.name = `Primary ${cylinder + 1}`;
    group.add(pipe);
    primaries.push(pipe);
  }

  const collector = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 2.4, radius * 2.4, frame.bore * 1.8, 18),
    material,
  );
  collector.rotation.x = Math.PI * 0.5;
  collector.position.set(frame.pitch * spec.cylinderCount * 0.42, -frame.bore * 0.20, frame.bore * 0.72);
  collector.name = spec.headerType === "4-2-1" ? "Tri-Y collector" : "Header collector";
  group.add(collector);

  const downpipe = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 2.2, radius * 2.2, frame.bore * 1.7, 18),
    material,
  );
  downpipe.position.set(frame.pitch * spec.cylinderCount * 0.42, -frame.bore * 0.75, frame.bore * 0.72);
  downpipe.name = "Downpipe";
  group.add(downpipe);

  group.userData.primaries = primaries;
  return group;
}
