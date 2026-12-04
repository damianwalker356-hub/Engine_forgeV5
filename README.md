# Engine Forge

Engine Forge is a static browser engine-design and dyno game. It has no build step, account,
backend, analytics, paywall, or runtime CDN dependency.

The current rebuild uses a full-screen garage, a live bottom hub, self-hosted Three.js, a
procedural engine assembly, and a fixed-step physics worker.

## Run locally

Serve this directory over HTTP (service workers do not work from `file://`):

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. The game saves the current engine spec in local storage and provides
JSON, GLB, STL, CSV, and PNG export controls.

## Deploy

Publish the repository root as static files with a host such as GitHub Pages. Keep `index.html`,
`main.js`, `catalog.js`, `enginePhysics.js`, `state/spec.js`, `physics/worker.js`,
`scene/`, `ui/`, `styles/`, `audio/`, `vendor/`, and `sw.js` at the same paths.

The service worker caches the app shell and all local JavaScript, CSS, Three.js modules, and assets
after the first successful load. Three.js is vendored locally; the game does not request packages
from a CDN at runtime.

## Tests

Run the physics/spec suite with Node.js:

```sh
npm test
```

Run the headless browser smoke suite while the static server is running:

```sh
npm run serve
# In a second terminal
npx playwright install chromium
npm run browser-check
```
