"use strict";

const CACHE_NAME = "engine-forge-static-v2";
const APP_FILES = [
  "./",
  "./index.html",
  "./main.js",
  "./catalog.js",
  "./enginePhysics.js",
  "./modeling/core.js",
  "./assets/favicon.svg",
  "./assets/parts/manifest.json",
  "./styles/tokens.css",
  "./styles/app.css",
  "./state/spec.js",
  "./ui/hub.js",
  "./ui/hud.js",
  "./ui/topbar.js",
  "./ui/toasts.js",
  "./audio/engine-sound.js",
  "./tools/export.js",
  "./physics/adapter.js",
  "./physics/worker.js",
  "./scene/frame.js",
  "./scene/garage.js",
  "./scene/materials.js",
  "./scene/resolver.js",
  "./scene/generators/block.js",
  "./scene/generators/head.js",
  "./scene/generators/rotating.js",
  "./scene/generators/intake.js",
  "./scene/generators/exhaust.js",
  "./scene/generators/ancillaries.js",
  "./vendor/three/build/three.module.js",
  "./vendor/three/examples/jsm/controls/OrbitControls.js",
  "./vendor/three/examples/jsm/loaders/GLTFLoader.js",
  "./vendor/three/examples/jsm/exporters/GLTFExporter.js",
  "./vendor/three/examples/jsm/exporters/STLExporter.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith("engine-forge-static-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && url.pathname.endsWith("/")) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
