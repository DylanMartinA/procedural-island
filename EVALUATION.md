# Evaluation

How the prototype holds up against the brief's success criteria: whether islands stay valid
across seeds, whether a seed rebuilds the same island, whether islands look like one set, how
fast generation is, and where the approach runs out. Everything here is for generator version 1.

## Validity across seeds

`npm run sweep` generates 1000 islands at the default params and 1000 more with every param
drawn at random from its full range, then places and scatters props on each one at full
density. Every island goes through `validateMesh` (finite values, no collapsed triangles, every
edge on exactly two triangles, consistent winding, positive volume) and the checks the
validator can't make:

- the outline and every underside ring go once round the center without crossing themselves
- each ring sits below the one above it, and reaches past it by under a tenth of the radius
- no part of the top dips below the rim
- no placement sits on a face steeper than its zone allows
- no corner of a prop's base floats above the ground or reaches out past the rim

| batch         | failing | island triangles | props over all islands | time  |
| ------------- | ------- | ---------------- | ---------------------- | ----- |
| defaults      | 0       | 1768 to 2480     | 45,625                 | 6.9 s |
| random params | 0       | 296 to 10,486    | 116,502                | 7.6 s |

The unit tests keep smaller batches of the same checks (50 seeds at the defaults, 50 with
random params, every param at its min and at its max, every terrace step count), so `npm test`
runs in about 2.5 seconds.

The sweep doesn't check that the top and the underside never pass through each other in
general. The top staying above the rim and the rings staying below it, each star-shaped around
the same axis, is what stands in for that.

## Determinism and reproducibility

All randomness comes from one seeded mulberry32 rng. Placement and props each draw from a
stream of their own, seeded from the island's seed, so changing the terrain params leaves
placements where they were wherever the outline doesn't move, and changing prop density never
moves the props already there.

`GENERATOR_VERSION` covers everything built from a seed and params: the island, its
placements and its props. It gets bumped whenever any of them would come out differently.
An island record (`src/generator/record.ts`) holds the seed, the generator version and the
params, which is what Elaris would store per user. `saveIslandRecord` and `loadIslandRecord`
write and read it as JSON. Loading rejects a record from another generator version, a seed
that isn't a whole number from 0 to 4294967295, and params that are missing, unknown or not
numbers, each with a message saying which, and runs the params through `clampParams`.

`hashMesh` is a 32-bit FNV-1a hash over the indices and the positions and face colors rounded
to steps of 0.0001, so it only needs integer math and a port can reproduce it exactly. The
golden hash tests pin 25 islands (5 seeds, including 0 and 4294967295, across 5 param sets:
the version 1 defaults, a small smooth island, a large lobed one with several tips, a terraced
one and the densest settings), with the params written out rather than read from
`DEFAULT_PARAMS`, since a stored record keeps its own params and the defaults can change
without a version bump. A round trip test saves a record, loads it, regenerates the island and
checks it gets the same hash.

To see how much engines actually differ, the generator was bundled and run under both Node's
V8 and the JavaScriptCore shell that ships with macOS (the engine behind Safari and iOS web
views), over 300 islands, half at the defaults and half with random params:

- every island's positions, normals, face colors and terrain metadata came out bit for bit
  the same, so every hash matched
- placements and prop transforms didn't. About 4% of their values differed, by at most
  9e-15, from the two engines' `Math.sin` and `Math.acos` disagreeing in the last bit. Every
  zone, prop kind and variant still matched

That's what the rounding in the hash is for. The island's own arrays are float32, which hides
differences that small, but placements are left as doubles.

## Visual consistency across seeds

Looked at by eye over seeds 0 to 11 at the defaults, with props:

- They read as one set. Every island has the same palette, the same faceted flat-shaded look,
  a grassy top with dirt showing on its steeper faces, brown strata down the sides and a grey
  tip, and trees gathered on the open ground with rocks along the edges and on hilltops.
- What changes from seed to seed is the outline (lobes, the direction and amount of stretch,
  notches), where the hills sit, and the layout of the props. From above, no two look alike.
- What doesn't is size and proportion. The radius, plateau height and underside depth are
  params rather than something drawn per seed, so at the defaults every island is about the
  same size, and the undersides, all the same taper, look much alike from the side. Islands
  of one generator version look like siblings.
- At the default 8 underside rings there are four strata, so only four of the palette's six
  strata colors ever show.

A top point spacing of 0.1 of the radius, against the default 0.08, looked almost the same at
the viewer's camera distance and would save about 16% of the island's triangles. The
benchmark below shows the island's triangle count isn't a cost worth saving, so the spacing
stayed where it was.

None of this has been checked against the original Elaris mockup yet, which the brief says
the proportions and styling should be finalized against.

## Performance

`npm run benchmark`, on an Apple M4 with 16 GB and Node 22.12. 50 seeds per preset
after a warmup, terrain being `generateIsland`, placement `placeOnIsland`, and props
`scatterProps` at full density. Each cell is the median, then the 95th percentile, then the
max.

| preset   | terrain ms           | placement ms    | props ms        | island triangles      | props           | prop triangles        |
| -------- | -------------------- | --------------- | --------------- | --------------------- | --------------- | --------------------- |
| defaults | 4.1 / 5.5 / 6.0      | 0.8 / 0.9 / 1.0 | 0.4 / 0.6 / 0.6 | 2098 / 2318 / 2332    | 47 / 65 / 69    | 1824 / 2638 / 2728    |
| large    | 4.0 / 5.4 / 5.7      | 3.8 / 4.7 / 4.8 | 1.1 / 1.4 / 1.4 | 2106 / 2328 / 2342    | 493 / 615 / 617 | 22094 / 27818 / 28368 |
| all min  | 30.8 / 33.4 / 45.5   | 0.8 / 1.0 / 1.0 | 0.8 / 1.0 / 1.1 | 3178 / 3192 / 3196    | 4 / 5 / 6       | 148 / 228 / 246       |
| all max  | 2.2 / 2.4 / 4.3      | 7.3 / 8.4 / 8.8 | 0.3 / 0.6 / 1.0 | 8462 / 8484 / 8486    | 86 / 231 / 333  | 3354 / 8872 / 16108   |
| densest  | 84.0 / 111.5 / 123.2 | 7.4 / 9.1 / 9.3 | 2.5 / 3.0 / 3.4 | 13368 / 14098 / 14606 | 630 / 729 / 771 | 27444 / 32238 / 34508 |

Large is the defaults at radius 16. Densest is radius 16, stretched and lobed as far as the
ranges go, with 128 outline points, a point spacing of 0.04 and 32 underside rings.

- At the defaults a whole island, placements and props included, takes about 5 ms.
- Terrain time follows the top's point count, not the radius, since the point spacing scales
  with the radius. Most of it is the Delaunay triangulation, which checks every triangle
  against every new point. That's fine at the default 400 to 650 points, but the all min and
  densest presets, with 1500 to 3200, take 30 to 120 ms.
- Placement and props used to walk every top triangle for each lookup, which put props on a
  large island at about 40 ms and on the densest at about 250 ms. They now go through a grid
  over the top's triangles and land on exactly the same triangles as before.
- Prop count follows the island's area, since placements are a fixed world unit apart. A
  radius 16 island at full density carries about 500 props and 22,000 prop triangles, ten
  times the island itself.

The viewer gives every face its own three vertices so the face colors don't blend, so a
default island is about 6300 vertices and 230 KB of positions, normals and colors on the GPU.
The props are one instanced mesh per variant, so an island with its props is at most 7 draw
calls. The production build is 624 KB of JavaScript, 157 KB gzipped, almost all of it
three.js.

## Limits of the approach

- **Shapes.** The outline is one radius per angle around the center, so there are no bays
  that curl back on themselves, no holes or arches, and never more than one landmass. The top
  is a height field, so no overhangs or caves, and the underside is always the outline tapered
  in toward the center, so undersides look alike.
- **Variety.** Size and proportions are params rather than drawn from the seed, so variety
  within one set of params comes from the outline and the hills. Deriving a few params from
  the seed would add more, without changing the generator.
- **Generation cost.** The triangulation grows with the square of the point count. It's
  cheap at the defaults but would need a smarter point location step before denser tops
  could be used on a phone.
- **Reproducibility.** The island mesh hash is checked, but placements and props aren't
  hashed, and their values already differ in the last bits between engines. A placement
  sitting right on a zone threshold could change zone on another engine or in a port. Rounding
  to 0.0001 also can't rule out a value landing within a hair of a rounding boundary, so a
  failing hash in a port means looking closer, not that the port is necessarily wrong.
- **Placement.** Zones come from slope, height and distance to the edge alone. There's no
  notion of paths, clearings, water or anything placed by hand, and props are two kinds with
  three variants each, with no lower detail versions for distance.
- **Measurements.** All timings are desktop V8. Nothing has been run on a phone yet.
