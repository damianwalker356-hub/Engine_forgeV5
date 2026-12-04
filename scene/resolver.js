const manifestUrl = new URL("../assets/parts/manifest.json", import.meta.url);
const glbCache = new Map();
let manifestPromise = null;

export function loadManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(manifestUrl)
      .then((response) => response.ok ? response.json() : { version: 1, entries: [] })
      .catch(() => ({ version: 1, entries: [] }));
  }
  return manifestPromise;
}

export async function resolvePart(partType, spec, tags, proceduralGenerator) {
  const manifest = await loadManifest();
  const compatible = findCompatibleEntry(manifest, partType, tags, spec);
  if (!compatible?.file) return proceduralGenerator(spec);
  let GLTFLoader;
  try {
    ({ GLTFLoader } = await import("../vendor/three/examples/jsm/loaders/GLTFLoader.js"));
  } catch {
    return proceduralGenerator(spec);
  }
  let group = glbCache.get(compatible.file);
  if (!group) {
    group = new Promise((resolve, reject) => {
      new GLTFLoader().load(compatible.file, (gltf) => resolve(gltf.scene), undefined, reject);
    }).catch(() => null);
    glbCache.set(compatible.file, group);
  }
  const loaded = await group;
  if (!loaded) return proceduralGenerator(spec);
  const result = loaded.clone(true);
  if (compatible.scale) applyScale(result, compatible.scale, spec);
  return result;
}

export function findCompatibleEntry(manifest, partType, tags, spec) {
  const entries = Array.isArray(manifest?.entries) ? manifest.entries : [];
  return entries.find((entry) =>
    entry.partType === partType &&
    (!Array.isArray(entry.compatibility) || entry.compatibility.every((tag) => tags.includes(tag))) &&
    (!entry.referenceDimensions || dimensionsMatch(entry.referenceDimensions, spec)),
  ) || null;
}

function dimensionsMatch(reference, spec) {
  if (!reference || typeof reference !== "object") return true;
  if (reference.cylinderCount && spec.cylinderCount > reference.cylinderCount * 1.25) return false;
  if (reference.boreMm && Math.abs(spec.boreMm - reference.boreMm) / reference.boreMm > 0.20) return false;
  if (reference.strokeMm && Math.abs(spec.strokeMm - reference.strokeMm) / reference.strokeMm > 0.20) return false;
  return true;
}

function applyScale(group, scale, spec) {
  const factor = scale?.uniform ? clamp(spec.boreMm / scale.referenceBoreMm, 0.8, 1.2) : 1;
  if (scale?.uniform) group.scale.setScalar(factor);
  if (scale?.axes) {
    group.scale.set(
      scale.axes.x ? clamp(spec[scale.axes.x] / scale.reference[scale.axes.x], 0.8, 1.2) : group.scale.x,
      scale.axes.y ? clamp(spec[scale.axes.y] / scale.reference[scale.axes.y], 0.8, 1.2) : group.scale.y,
      scale.axes.z ? clamp(spec[scale.axes.z] / scale.reference[scale.axes.z], 0.8, 1.2) : group.scale.z,
    );
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
