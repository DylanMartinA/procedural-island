# Procedural Island

> This repository was rebuilt in 2026 from an earlier prototype. Commit dates follow a
> reconstructed timeline of the original work rather than when these commits were made.

A prototype that generates low-poly 3D floating islands from a numeric seed, built as a
feasibility study for Elaris. Elaris is a recycling app where every user gets a small island of
their own that becomes more lush as they recycle. Rather than modeling an island per account,
the app would generate one from a seed: a complete landmass, underside included, with its own
outline and terrain but the same art style as every other island. The same seed, params and
generator version always rebuild the same island, so those are all the app has to store. This
repo is standalone and doesn't depend on anything else in Elaris.

The questions it's here to answer are whether the islands look good, whether generating them
is fast enough for a phone, and whether there's room to place trees and other details on the
terrain. [EVALUATION.md](EVALUATION.md) has the results: the seed sweep, reproducibility across
JavaScript engines, how consistent the islands look, the benchmark, the routes into a Flutter
app, and where the approach runs out.

## Setup

Requires Node 22.12 or newer.

```sh
npm install
```

## Commands

```sh
npm run dev           # the viewer, at http://localhost:5173 by default
npm test              # the Vitest suite, about 2.5 seconds
npx tsc --noEmit      # type check
npm run sweep         # 2000 islands through every check, about 15 seconds
npm run benchmark     # generation times and triangle counts
npm run cross-engine  # JavaScriptCore against V8, macOS only
npm run format        # Prettier over src, scripts and index.html
npm run build         # production build in dist/, served by npm run preview
```

**Tests** live in `__tests__` folders next to the code they cover. Along with tests for each
step, the golden hash tests pin the mesh hashes of 25 islands (5 seeds, including 0 and
4294967295, across 5 param sets). Those hashes only change together with a bump of
`GENERATOR_VERSION`.

**The sweep** (`scripts/sweep.ts`) generates 1000 islands at the default params and 1000 more
with every param drawn at random from its range, then places and scatters props on each one at
full tree density. Every island goes through `validateMesh` and the checks the validator can't
make:

- the outline and every underside ring go once round the center without crossing themselves
- each ring sits below the one above it, and reaches past it by under a tenth of the radius
- no part of the top dips below the rim
- no placement sits on a face steeper than its zone allows
- no corner of a prop's base floats above the ground or reaches out past the rim

It prints a line per batch and that batch's first ten failures, and exits with code 1 if
anything failed. The unit tests run smaller batches of the same checks, 50 seeds at a time.

**The benchmark** (`scripts/benchmark.ts`) times terrain (`generateIsland`), placement
(`placeOnIsland`) and props (`scatterProps` at full tree density) over 50 seeds for each of five
presets: the defaults, a large island at radius 16, every param at its min, every param at its
max, and the densest settings the ranges allow. It warms up on 20 islands first, then prints the
median, 95th percentile and max of each time and of the island triangle, prop and prop triangle
counts. The first line it prints is the CPU model and Node version.

**The cross-engine check** (`scripts/cross-engine.ts`) bundles `scripts/cross-engine-probe.ts`
with esbuild and runs the same bundle under the JavaScriptCore shell that ships with macOS (the
engine behind Safari and iOS web views) and under Node's V8. The probe generates 300 islands,
half at the defaults and half with random params, along with their placements and props. The
script reports whether the island and prop mesh arrays match byte for byte, whether every zone,
prop kind and variant matches, and how many placement and prop values differ and by how much.
It needs macOS for the JavaScriptCore shell, and on any other system it says so and exits with
code 1. It also exits with code 1 if anything differs beyond the last bits of placement and prop
values.

## Using the viewer

Run `npm run dev` and open the local URL Vite prints. Drag to orbit, scroll to zoom, right-drag
to pan. The island is flat shaded in its face colors, under a soft sky light and a warm sun,
against a sky gradient with a little fog, and bobs and turns slowly on its own.

**Seed.** Add `?seed=` to the URL to pick an island, for example
http://localhost:5173/?seed=1234. Seeds are whole numbers from 0 to 4294967295. Without one, or
with anything else, it shows seed 42. Changing the seed in the panel writes it back into the
URL, so a reload or a shared link comes back to the same island. Params aren't in the URL yet,
so a reload resets them.

**Panel.** The panel in the top right has, from the top:

- **seed**, **random seed** and **compare seeds**.
- **footprint**, **top surface** and **underside** folders, with a slider for every island
  param in the order the generator uses them. The sliders cover the same ranges `clampParams`
  allows, and the island regenerates as they move.
- **placement**, with **show zones**. It puts a dot on every placement in its zone's color: cyan
  for open ground, yellow for rocky, orange for steep and pink for the rim. Off by default.
- **props**, with **show props** and **tree density**. Tree density runs from 0, no trees, to 1,
  a tree on every open placement. Moving it rebuilds only the props, not the island, and
  raising it only ever adds trees. Rocks stay at any density.

**Compare view.** Turning on compare seeds swaps the island for a 4 by 4 grid: the current seed
and the 15 after it, all on the current params, without props or zone dots. Each row and column
is as wide as the biggest island in it, and the camera moves in or out to fit the whole grid, so
it keeps working as the radius changes. The seed field and random seed move the grid to a new
first seed. Click an island to open it on its own, the same as typing its seed in. Turning
compare off goes back to the single island with the camera where it was.

**Stats panel.** The panel in the bottom left shows the island's triangle count, the number of
props and their triangles, and how many milliseconds terrain, placement and props took to
generate. The times are split the same way as the benchmark's and cover only the generator,
not building the GPU geometry. The first numbers after a page load include JIT warmup and run
high. It's hidden in compare view.

## How the generator is laid out

`src/generator/` is plain TypeScript with no dependencies and no DOM or Three.js access, so it
can be ported to Dart later. All randomness comes from a seeded mulberry32 rng in `random.ts`.
The island, its placements and its props are three separate steps, each taking the island's
seed:

```ts
const island = generateIsland(seed, params)
const placements = placeOnIsland(island, seed)
const { meshes, props } = scatterProps(island, placements, seed, treeDensity)
```

### The island

`generateIsland` in `island.ts` clamps the params to their safe ranges, then runs these steps
in a fixed order, all drawing from one seeded rng:

1. **Footprint** (`footprint.ts`). An irregular outline around the origin. Its radius comes
   from simplex noise sampled around a circle, so the start and end meet without a seam, with a
   domain warp that bunches some bumps together and stretches others out. The outline is then
   stretched along a random axis, and about half the islands get one or two lobes bulging out
   of it.
2. **Height field** (`topSurface.ts`). A plateau that eases down to the rim through a
   smoothstep band, with fBm noise over it. The rim sits at y = 0. An optional terrace setting
   rounds the heights to evenly spaced levels for a stepped top.
3. **Underside** (`underside.ts`, `tips.ts`). Rings below the rim that taper in toward the
   center, their radii nudged by noise. A short ledge after every second ring groups them into
   strata. Most islands at the default size close with a single tip below the center. Bigger
   ones get a tip for about every 3.5 units of average radius, spread around under the last
   ring with the first one toward its furthest point, and a hub between them. The depth scales
   with the footprint's average radius.
4. **Top surface** (`topPoints.ts`, `triangulate.ts`, `insertEdges.ts`). The outline's points
   plus a jittered grid of points inside it, kept clear of the outline, joined up by a Delaunay
   triangulation (Bowyer-Watson). Any outline edge the triangulation misses gets flipped in, and
   the triangles outside the outline are dropped. The point spacing scales with the radius, so
   a bigger island gets the same number of points, just further apart.
5. **Mesh** (`mesh.ts`). The top's triangles, quads down the sides hanging off the rim's own
   vertices and through each ring, then a fan from each tip and the hub's triangles.
6. **Normals** (`normals.ts`). Area-weighted vertex normals.
7. **Colors** (`colors.ts`, `palette.ts`). One color per face. On the top, grass goes from a
   darker green low down to a lighter one up high, and gives way to dirt on slopes past about
   32 degrees. On the underside, each stratum gets its own band of rock color, and the stratum
   the tips hang from is always the grey one.

It returns plain typed arrays: `positions` and `normals` as `Float32Array` (x, y, z per
vertex), `indices` as a `Uint32Array` (three per triangle, counter-clockwise seen from
outside), and `faceColors` as a `Float32Array` with one sRGB color from 0 to 1 per triangle,
in index order. The colors are per face, so a renderer has to give each face its own corners,
or they'll blend across shared vertices. Alongside them, `terrain` (from `terrain.ts`) has the
height, slope and distance to the edge of every top vertex, for placement to use. At the
defaults, the first 1000 seeds come out between 2280 and 2992 triangles. Seed 42 has 1260
vertices and 2516 triangles.

The params are in `params.ts`: the footprint's size and shape, the top's point spacing,
heights, noise and terraces, and the underside's ring count, depth and noise. `DEFAULT_PARAMS`
holds the values it's tuned with and `PARAM_RANGES` the ranges `clampParams` keeps them inside.
`noise.ts` is the 2D simplex noise and `fbm.ts` layers it into fractal noise.

### Placements and props

`placeOnIsland` in `placement.ts` scatters spots over the top with Poisson disk sampling
(`poisson.ts`), one world unit apart. Each gets the normal of the face it's on and a zone from
`zones.ts`: rim within half a unit of the edge, steep past 40 degrees, rocky past 30 degrees,
within a unit of the edge or in the top tenth of the island's height, and open everywhere else.

`scatterProps` in `props.ts` builds three tree meshes and three rock meshes for the island
(`tree.ts`, `rock.ts`, put together with `propMesh.ts`), then puts a tree on open placements and
a rock on every rocky one, each with a variant, a turn and a scale of its own. Steep and rim
ground get nothing. Trees stand straight up and rocks lie along the slope, and both sink just
far enough that no corner of the base is left in the air. `meshes` has the six meshes, in the
same layout as the island's arrays, and `props` says where each one goes.

Placement and props each draw from an rng stream of their own. Changing tree density never
moves the props already there, and the props can be rebuilt without regenerating the island.

### Records and reproducibility

The same seed, params and generator version always produce the same island, placements and
props. `GENERATOR_VERSION` in `version.ts` covers all three, and gets bumped whenever any of
them would come out differently for an existing seed and params.

`record.ts` has the island record, which is what Elaris would store per user: the seed, the
generator version and the params. Loading rejects a record from another generator version, a
seed that isn't a whole number from 0 to 4294967295, and params that are missing, unknown or
not numbers, each with a message saying which, and clamps the params it keeps.

```ts
const json = saveIslandRecord(createIslandRecord(1234, params))

const record = loadIslandRecord(json)
const island = generateIsland(record.seed, record.params)
```

`hashMesh` in `hash.ts` is a 32-bit FNV-1a hash of an island's mesh, with the values rounded to
steps of 0.0001 so a port in another language can reproduce it exactly. `validateMesh` in
`validate.ts` returns a list of problems with a mesh, empty when it's fine: values that aren't
finite, collapsed triangles, edges not shared by exactly two triangles, neighboring triangles
that disagree about which side is out, and a signed volume that isn't positive.

### The viewer and scripts

`src/viewer/` is the only code that touches Three.js or the DOM.

- `viewer.ts` sets up the scene, lights and camera, and wires the panel to the generator.
- `gui.ts` is the panel, and `seed.ts` reads and writes the seed in the URL.
- `island.ts` turns generator output into geometry, `props.ts` draws the props as one instanced
  mesh per variant, and `zoneOverlay.ts` draws the zone dots.
- `compare.ts`, `framing.ts` and `views.ts` lay out the compare grid, fit the camera to it, and
  switch between it and the single island.
- `stats.ts` is the stats panel.

`scripts/` holds the node scripts behind `npm run sweep`, `npm run benchmark` and
`npm run cross-engine`, run with tsx.
