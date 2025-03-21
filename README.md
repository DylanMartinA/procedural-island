# Procedural Island

> This repository was rebuilt in 2026 from an earlier prototype. Commit dates follow a
> reconstructed timeline of the original work rather than when these commits were made.

A prototype for generating 3D floating islands from a numeric seed. It's a feasibility study
for Elaris, a recycling app where every user gets their own small island that becomes more
lush as they recycle. Rather than modeling an island per account, the idea is to generate one:
a seed goes in, and out comes a complete low-poly landmass, including its underside, that has
its own shape and terrain but shares a consistent art style with every other island. The same
seed and generator version should always rebuild the same island, so an app only needs to
store the seed. This repo is standalone and doesn't depend on anything else in Elaris. It's
here to answer whether the approach looks good, stays fast enough for mobile, and leaves room
to place trees and other details on the terrain later.

## What it generates

Stage 1 is done: one closed, low-poly island per seed, with no params beyond the seed yet.
`generateIsland(seed)` in `src/generator/island.ts` runs these steps in a fixed order, all
drawing from one seeded rng:

1. **Footprint.** An irregular outline around the origin, from simplex noise sampled around a
   circle so the start and end meet without a seam.
2. **Top surface.** Copies of the outline scaled in toward the center, with a plateau that
   eases down to the rim through a smoothstep band, plus some gentle noise. The rim sits at
   y = 0.
3. **Underside.** Rings below the rim that taper in to a single tip, their radii nudged by
   noise without ever crossing. The depth scales with the footprint's average radius.
4. **Mesh.** A fan and quads across the top, quads down the sides hanging off the rim's own
   vertices, and a fan into the tip.
5. **Normals.** Area-weighted vertex normals.

It returns plain typed arrays: `positions` and `normals` as `Float32Array` (x, y, z per
vertex) and `indices` as a `Uint32Array` (three per triangle, counter-clockwise seen from
outside). The default island has 1538 vertices and 3072 triangles.

`validateMesh` in `src/generator/validate.ts` returns a list of problems, empty when the mesh
is fine. It checks for NaN or infinite values, collapsed triangles, edges not shared by
exactly two triangles, neighboring triangles that disagree about which side is out, and a
signed volume that isn't positive. The tests run it over 300 seeds.

The viewer draws the whole island in one flat-shaded green for now, underside included.

## Layout

- `src/generator/` is the island generator. Plain TypeScript with no dependencies and no DOM
  or Three.js access, so it can be ported to Dart later. All randomness comes from a seeded rng.
- `src/viewer/` is the Three.js viewer for looking at generated islands.

## Setup

Requires Node 22.12 or newer.

```sh
npm install
```

## Running

```sh
npm run dev
```

Then open the local URL Vite prints (http://localhost:5173 by default). Drag to orbit, scroll
to zoom, right-drag to pan.

Add `?seed=` to the URL to pick an island, for example http://localhost:5173/?seed=1234.
Seeds are whole numbers from 0 to 4294967295. Without one, or with anything else, it shows
seed 42.

`npm run build` makes a production build in `dist/`, and `npm run preview` serves it.

## Testing

```sh
npm test
npx tsc --noEmit
```

`npm test` runs the Vitest suite once. Tests live in `__tests__` folders next to the code they
cover. `npm run format` runs Prettier over the source.
