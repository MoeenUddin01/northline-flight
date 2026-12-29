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

The aircraft, hangars, balloon, airfield equipment, mountain range, vegetation,
rocks and animated birds use locally stored, freely licensed models. Sky,
lighting and ground textures also use CC0 source assets. See
`ASSET_CREDITS.md` for the sources. To restore the downloads, run
`python3 scripts/fetch-assets.py` with curl installed. The checked-in assets
are optimized for the web. After restoring downloads, run
`python3 scripts/optimize-assets.py` with Pillow and ffmpeg installed to
resize textures again.

The Three.js scene controls placement, flight, camera movement, lighting,
terrain layout and visual effects.
The water uses a low-resolution planar reflection updated at most once per
second on capable devices. Low-power devices use a tinted water surface.
Repeated vegetation and stones are instanced to reduce draw calls. The
aircraft loads first, followed by scenery and textures in the background.
