import * as THREE from "three";
import { getMaterial } from "../catalog.js";

export function createPBRMaterial(materialId, finish = "machined") {
  const catalog = getMaterial(materialId);
  const color = new THREE.Color(catalog.color);
  const roughness = finish === "polished" ? 0.16 : finish === "cast" ? catalog.roughness + 0.08 : catalog.roughness;
  const material = new THREE.MeshPhysicalMaterial({
    color,
    roughness: Math.min(0.9, roughness),
    metalness: catalog.metalness,
    clearcoat: finish === "polished" ? 0.22 : 0.06,
    clearcoatRoughness: 0.16,
  });
  material.name = catalog.name;
  return material;
}
