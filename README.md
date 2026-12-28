# Northline Flight Study

A scroll-driven Three.js aviation experience.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Scroll through the five chapters to
take off, cruise, inspect the aircraft and return to the airfield.
The motion control pauses ambient animation. Reduced-motion preferences
are respected.

## Production build

```sh
npx vite build
npx vite preview
```

The build is written to `dist/`. Asset credits are in
`ASSET_CREDITS.md`.

## Scene assets

Alps Field and Rocky Terrain are local CC0 Poly Haven assets. The biplane,
airfield and birds are procedural Three.js geometry in `scene.js`.
The water uses a low-resolution planar reflection updated every fourth
render, with a tinted surface and subtle ripples. Static model parts are
batched by material to reduce draw calls.
