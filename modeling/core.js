import * as THREE from "three";

export const GEOMETRY_TOLERANCES = Object.freeze({
  linearM: 1e-4,
  angularRad: 1e-5,
  normalLength: 1e-6,
});

export function createExtrudedProfile(profile, options = {}) {
  if (!profile || typeof profile !== "object" || !Array.isArray(profile.points) || profile.points.length < 3) {
    throw new TypeError("An extruded profile requires at least three 2D points.");
  }
  const shape = new THREE.Shape();
  const first = profile.points[0];
  shape.moveTo(first.x, first.y);
  for (let index = 1; index < profile.points.length; index++) {
    const point = profile.points[index];
    if (point.curve) {
      shape.quadraticCurveTo(point.curve[0], point.curve[1], point.x, point.y);
    } else {
      shape.lineTo(point.x, point.y);
    }
  }
  shape.closePath();
  const depth = positiveFinite(options.depth, "extrusion depth");
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: Boolean(options.bevelEnabled),
    bevelSegments: clampInteger(options.bevelSegments, 0, 8, 2),
    bevelSize: positiveFinite(options.bevelSize, "bevel size", true),
    bevelThickness: positiveFinite(options.bevelThickness, "bevel thickness", true),
    curveSegments: clampInteger(options.curveSegments, 3, 32, 8),
  });
  geometry.translate(0, 0, options.centerZ ? -depth * 0.5 : 0);
  geometry.computeVertexNormals();
  validateGeometry(geometry);
  return geometry;
}

export function createRevolvedProfile(profile, options = {}) {
  if (!profile || !Array.isArray(profile.points) || profile.points.length < 2) {
    throw new TypeError("A revolved profile requires at least two radial/axial points.");
  }
  const points = profile.points.map((point) => new THREE.Vector2(
    positiveFinite(point.radius, "profile radius"),
    finiteNumber(point.axial, "profile axial position"),
  ));
  const geometry = new THREE.LatheGeometry(
    points,
    clampInteger(options.segments, 8, 128, 32),
    finiteNumber(options.phiStart, "lathe start", true),
    positiveFinite(options.phiLength, "lathe arc", true),
  );
  geometry.computeVertexNormals();
  validateGeometry(geometry);
  return geometry;
}

export function createSweptTube(points, radius, options = {}) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new TypeError("A swept tube requires at least two points.");
  }
  const vectors = points.map((point) => {
    if (point instanceof THREE.Vector3) return point.clone();
    if (Array.isArray(point) && point.length === 3) return new THREE.Vector3(point[0], point[1], point[2]);
    if (typeof point === "object") return new THREE.Vector3(
      finiteNumber(point.x, "tube x"),
      finiteNumber(point.y, "tube y"),
      finiteNumber(point.z, "tube z"),
    );
    throw new TypeError("Invalid tube point.");
  });
  const tubeRadius = positiveFinite(radius, "tube radius");
  const curve = options.closed
    ? new THREE.CatmullRomCurve3(vectors, true, "centripetal")
    : new THREE.CatmullRomCurve3(vectors, false, "centripetal");
  const geometry = new THREE.TubeGeometry(
    curve,
    clampInteger(options.tubularSegments, 4, 256, 32),
    tubeRadius,
    clampInteger(options.radialSegments, 4, 64, 12),
    Boolean(options.closed),
  );
  geometry.computeVertexNormals();
  validateGeometry(geometry);
  return geometry;
}

export function createRigidTransform({ position = [0, 0, 0], rotationDeg = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(
    finiteNumber(rotationDeg[0], "rotation x") * Math.PI / 180,
    finiteNumber(rotationDeg[1], "rotation y") * Math.PI / 180,
    finiteNumber(rotationDeg[2], "rotation z") * Math.PI / 180,
  ));
  matrix.compose(
    new THREE.Vector3(
      finiteNumber(position[0], "position x"),
      finiteNumber(position[1], "position y"),
      finiteNumber(position[2], "position z"),
    ),
    quaternion,
    new THREE.Vector3(
      positiveFinite(scale[0], "scale x"),
      positiveFinite(scale[1], "scale y"),
      positiveFinite(scale[2], "scale z"),
    ),
  );
  return matrix;
}

export function mirrorObject(object, axis = "x") {
  if (!["x", "y", "z"].includes(axis)) throw new RangeError("Mirror axis must be x, y or z.");
  const scale = object.scale.clone();
  scale[axis] *= -1;
  object.scale.copy(scale);
  return object;
}

export function validateGeometry(geometry) {
  const position = geometry?.attributes?.position;
  if (!position) throw new TypeError("Geometry has no position attribute.");
  for (let index = 0; index < position.array.length; index++) {
    if (!Number.isFinite(position.array[index])) {
      throw new RangeError("Geometry contains a NaN or infinite vertex.");
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) {
    throw new RangeError("Geometry has an empty or invalid bounding box.");
  }
  if (!Number.isFinite(geometry.boundingSphere?.radius) || geometry.boundingSphere.radius < 0) {
    throw new RangeError("Geometry has an invalid bounding sphere.");
  }
  return geometry;
}

export function geometryStats(object) {
  let triangles = 0;
  let vertices = 0;
  let meshes = 0;
  let finite = true;
  object?.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    meshes++;
    const position = child.geometry.attributes?.position;
    if (position) {
      vertices += position.count;
      if (child.geometry.index) triangles += child.geometry.index.count / 3;
      else triangles += position.count / 3;
      for (let index = 0; index < position.array.length; index++) {
        if (!Number.isFinite(position.array[index])) { finite = false; break; }
      }
    }
  });
  return { meshes, vertices, triangles: Math.round(triangles), finite };
}

export function boundsForObject(object) {
  if (!object) return null;
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return {
    min: { x: box.min.x, y: box.min.y, z: box.min.z },
    max: { x: box.max.x, y: box.max.y, z: box.max.z },
    size: { x: size.x, y: size.y, z: size.z },
    center: { x: center.x, y: center.y, z: center.z },
  };
}

export function disposeObject(object) {
  object?.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((material) => material.dispose());
    }
  });
}

export function hashGeometryParameters(parameters) {
  let value = 2166136261;
  const text = JSON.stringify(parameters);
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return `ef-${(value >>> 0).toString(16)}`;
}

function finiteNumber(value, label, allowZero = false) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError(`${label} must be a finite number.`);
  if (!allowZero && number === 0) throw new RangeError(`${label} cannot be zero.`);
  return number;
}

function positiveFinite(value, label, allowZero = false) {
  const number = finiteNumber(value, label, allowZero);
  if (!allowZero && number <= 0) throw new RangeError(`${label} must be positive.`);
  if (allowZero && number < 0) throw new RangeError(`${label} must be nonnegative.`);
  return number;
}

function clampInteger(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}
