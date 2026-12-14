// Serve MapLibre's self-contained web worker from our own origin (public/maplibre/).
// MapLibre otherwise derives the worker URL from its bundle location, which bundlers rewrite,
// and a same-origin worker keeps the CSP to worker-src 'self'. Runs before dev and build.
const fs = require("node:fs");
const path = require("node:path");

const source = path.join(__dirname, "..", "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs");
const target = path.join(__dirname, "..", "public", "maplibre", "maplibre-gl-worker.mjs");
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.copyFileSync(source, target);
