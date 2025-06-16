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

Stages 1 and 2 are done: one closed, low-poly, colored island per seed, params for its shape
and terrain, and a viewer for tuning the params and comparing seeds side by side.
`generateIsland(seed, params)` in `src/generator/island.ts` clamps the params to their safe
ranges, then runs these steps in a fixed order, all drawing from one seeded rng:

1. **Footprint.** An irregular outline around the origin. Its radius comes from simplex noise
   sampled around a circle, so the start and end meet without a seam, with a domain warp that
   bunches some bumps together and stretches others out. The outline is then stretched along a
   random axis, and about half the islands get one or two lobes bulging out of it.
2. **Height field.** A plateau that eases down to the rim through a smoothstep band, with
   fBm noise over it. The rim sits at y = 0. An optional terrace setting rounds the heights to
   evenly spaced levels for a stepped top.
3. **Underside.** Rings below the rim that taper in toward the center, their radii nudged by
   noise. A short ledge after every second ring groups them into strata. Most islands at the
   default size close with a single tip below the center. Bigger ones get a tip for about every
   3.5 units of average radius, spread around under the last ring with the first one toward its
   furthest point, and a hub between them. The depth scales with the footprint's average radius.
4. **Top surface.** The outline's points plus a jittered grid of points inside it, kept clear
   of the outline, joined up by a Delaunay triangulation (Bowyer-Watson). Any outline edge the
   triangulation misses gets flipped in, and the triangles outside the outline are dropped. The
   point spacing scales with the radius, so a bigger island gets the same number of points,
   just further apart.
5. **Mesh.** The top's triangles, quads down the sides hanging off the rim's own vertices and
   through each ring, then a fan from each tip and the hub's triangles.
6. **Normals.** Area-weighted vertex normals.
7. **Colors.** One color per face, from the palette in `src/generator/palette.ts`. On the top,
   grass goes from a darker green low down to a lighter one up high, and gives way to dirt on
   slopes past about 32 degrees. On the underside, each stratum gets its own band of rock
   color, and the stratum the tips hang from is always the grey one.

It returns plain typed arrays: `positions` and `normals` as `Float32Array` (x, y, z per
vertex), `indices` as a `Uint32Array` (three per triangle, counter-clockwise seen from
outside), and `faceColors` as a `Float32Array` with one sRGB color from 0 to 1 per triangle,
in index order. The colors are per face, so a renderer has to give each face its own corners,
or they'll blend across shared vertices. At the defaults, the first 1000 seeds come out between
1768 and 2480 triangles. Seed 42 has 1004 vertices and 2004 triangles.

The params are in `src/generator/params.ts`: the footprint's size and shape, the top's point
spacing, heights, noise and terraces, and the underside's ring count, depth and noise.
`DEFAULT_PARAMS` holds the values it's tuned with and `PARAM_RANGES` the ranges `clampParams`
keeps them inside.

`validateMesh` in `src/generator/validate.ts` returns a list of problems, empty when the mesh
is fine. It checks for NaN or infinite values, collapsed triangles, edges not shared by
exactly two triangles, neighboring triangles that disagree about which side is out, and a
signed volume that isn't positive. The tests run it over 50 seeds at the defaults, 50 more
with random params, every param at its min and at its max, and every terrace step count.
`npm run sweep` runs it over 1000 seeds at the defaults and 1000 with random params, along with
the checks it can't make: the outline and every underside ring staying star-shaped, each ring
sitting below the one above and not reaching far past it, and the top never dipping below the
rim. It also places and scatters props on every island, and checks that nothing is placed on a
face steeper than its zone allows and that no prop's base floats above the ground or reaches
out past the rim.

## Layout

- `src/generator/` is the island generator. Plain TypeScript with no dependencies and no DOM
  or Three.js access, so it can be ported to Dart later. All randomness comes from a seeded rng.
  `island.ts` runs the steps, and each step has its own file: `footprint.ts`, `topSurface.ts`
  for the heights, `underside.ts` and `tips.ts`, `topPoints.ts` with `triangulate.ts` and
  `insertEdges.ts`, `mesh.ts`, `normals.ts`, and `colors.ts`.
- `src/viewer/` is the Three.js viewer for looking at generated islands. `viewer.ts` sets up
  the scene, `gui.ts` the panel, `island.ts` turns generator output into geometry, and
  `compare.ts` and `framing.ts` handle the compare view.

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
to zoom, right-drag to pan. The island is flat shaded in its face colors, under a soft sky
light and a warm sun, against a sky gradient with a little fog, and bobs and turns slowly on
its own.

Add `?seed=` to the URL to pick an island, for example http://localhost:5173/?seed=1234.
Seeds are whole numbers from 0 to 4294967295. Without one, or with anything else, it shows
seed 42.

The panel in the top right has the seed, a random seed button, a compare seeds toggle, and a
slider for every param, grouped into footprint, top surface and underside. The sliders cover
the same ranges `clampParams` allows, and the island regenerates as they move. Changing the
seed updates `?seed=` in the URL. Params aren't in the URL yet, so a reload resets them.

Turning on compare seeds swaps the island for a 4 by 4 grid: the current seed and the 15 after
it, all on the current params. Each row and column is as wide as the biggest island in it, and
the camera moves in or out to fit the whole grid, so it keeps working as the radius changes.
The seed field and random seed move the grid to a new first seed. Click an island to open it on
its own, the same as typing its seed in. Turning compare off goes back to the single island
with the camera where it was.

`npm run build` makes a production build in `dist/`, and `npm run preview` serves it.

## Testing

```sh
npm test
npx tsc --noEmit
```

`npm test` runs the Vitest suite once. Tests live in `__tests__` folders next to the code they
cover. `npm run format` runs Prettier over the source.
