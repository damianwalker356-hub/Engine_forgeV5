import { GLTFExporter } from "../vendor/three/examples/jsm/exporters/GLTFExporter.js";
import { STLExporter } from "../vendor/three/examples/jsm/exporters/STLExporter.js";

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(filename, text, mime = "application/json") {
  downloadBlob(filename, new Blob([text], { type: mime }));
}

export function exportGLB(root, filename) {
  const exporter = new GLTFExporter();
  exporter.parse(
    root,
    (result) => downloadBlob(filename, new Blob([result], { type: "model/gltf-binary" })),
    (error) => console.error("GLB export failed", error),
    { binary: true, onlyVisible: true },
  );
}

export function exportSTL(root, filename) {
  const exporter = new STLExporter();
  const text = exporter.parse(root);
  downloadText(filename, text, "model/stl");
}
