# Engine Forge

Engine Forge is a static browser game. It has no build step, account, backend, or analytics.

## Run locally

Serve this directory over HTTP (service workers do not work from `file://`):

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. The game saves the current engine spec in local storage and provides JSON import/export controls.

## Deploy

Publish the repository root as static files with a host such as GitHub Pages. Keep `index.html`, `engine-dynamics.js`, `enginePhysics.js`, `enginePhysicsRuntime.js`, `engineSpec.js`, and `sw.js` at the same path.

The service worker caches the app shell and local JavaScript after its first successful load. The 3D studio currently loads Three.js and its controls/environment modules from `esm.sh`, so 3D rendering still requires network access and is not available offline. The rest of the app does not need a backend.

## Tests

Run the physics/spec self-test and regression scripts with Node.js:

```sh
node tools/selftest.mjs
for test in test-*.cjs; do node "$test"; done
```
