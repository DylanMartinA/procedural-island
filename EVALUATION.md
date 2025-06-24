# Evaluation

How the prototype holds up against the brief's success criteria: whether islands stay valid
across seeds, whether a seed rebuilds the same island, whether islands look like one set, how
fast generation is, and where the approach runs out. Everything here is for generator version 2.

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
| defaults      | 0       | 2280 to 2992     | 52,680                 | 7.1 s |
| random params | 0       | 296 to 10,486    | 125,918                | 7.7 s |

The unit tests keep smaller batches of the same checks (50 seeds at the defaults, 50 with
random params, every param at its min and at its max, every terrace step count), so `npm test`
runs in about 2.5 seconds.

The sweep doesn't check that the top and the underside never pass through each other in
general. The top staying above the rim and the rings staying below it, each star-shaped around
the same axis, is what stands in for that.

## Determinism and reproducibility

All randomness comes from one seeded mulberry32 rng. Placement and props each draw from a
stream of their own, seeded from the island's seed, so changing the terrain params leaves
placements where they were wherever the outline doesn't move, and changing tree density never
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

To see how much engines actually differ, `npm run cross-engine` bundles the generator and runs
it under both Node's V8 and the JavaScriptCore shell that ships with macOS (the engine behind
Safari and iOS web views), over 300 islands, half at the defaults and half with random params.
It needs macOS for that shell. On Node 22.12:

- every island's positions, normals, indices, face colors and terrain metadata came out bit
  for bit the same, so every hash matched, and so did the prop meshes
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
- The default 12 underside rings make six strata, one for each of the palette's strata
  colors.

A top point spacing of 0.1 of the radius, against the default 0.08, looked almost the same at
the viewer's camera distance and would save about 13% of the island's triangles. The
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
| defaults | 4.2 / 5.9 / 6.1      | 0.8 / 1.0 / 1.1 | 0.4 / 0.5 / 0.6 | 2610 / 2830 / 2844    | 53 / 71 / 76    | 2214 / 2924 / 3092    |
| large    | 4.3 / 5.7 / 8.0      | 3.9 / 4.9 / 5.9 | 1.1 / 1.5 / 2.0 | 2618 / 2840 / 2854    | 495 / 618 / 619 | 22428 / 28108 / 28712 |
| all min  | 31.3 / 38.6 / 49.7   | 0.9 / 1.1 / 1.6 | 0.9 / 1.1 / 2.2 | 3178 / 3192 / 3196    | 4 / 5 / 6       | 148 / 228 / 246       |
| all max  | 2.3 / 3.3 / 4.8      | 7.2 / 8.5 / 9.3 | 0.4 / 0.7 / 1.8 | 8462 / 8484 / 8486    | 98 / 242 / 367  | 3828 / 10016 / 18180  |
| densest  | 84.9 / 111.7 / 127.3 | 7.5 / 9.0 / 9.5 | 2.5 / 3.0 / 3.0 | 13368 / 14098 / 14606 | 641 / 743 / 790 | 28752 / 33642 / 35944 |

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
  radius 16 island at full density carries about 500 props and 22,000 prop triangles, more
  than eight times the island itself.

The viewer gives every face its own three vertices so the face colors don't blend, so a
default island is about 7800 vertices and 280 KB of positions, normals and colors on the GPU.
The props are one instanced mesh per variant, so an island with its props is at most 7 draw
calls. The production build is 624 KB of JavaScript, 157 KB gzipped, almost all of it
three.js.

## Mobile integration

Elaris is leaning toward Flutter. Nothing below has been tried on a device yet.

### Against a mobile budget

As a working rule of thumb rather than anything measured here, one scene on a mid-range phone
can afford around 100,000 triangles and under 100 draw calls a frame. Against that, from the
benchmark medians:

| scene                                    | triangles | draw calls | prop instances |
| ---------------------------------------- | --------- | ---------- | -------------- |
| one island at the defaults, full density | 4,800     | 7          | 53             |
| one radius 16 island, full density       | 25,000    | 7          | 495            |
| the densest settings, full density       | 42,100    | 7          | 641            |
| ten default islands, like a friends view | 48,200    | 70         | 530            |
| the compare grid, 16 islands, no props   | 41,800    | 16         | 0              |

Even the extremes stay under half the triangle budget. Prop meshes are made per island, so
islands can't share their instanced draws, and draw calls are what would run out first in a
view with a lot of islands. Merging an island's props into one mesh per kind would cut that to
3 per island.

Generation runs once when an island loads, and again for the props only when the tree density
changes, not per frame. A phone runs JavaScript several times slower than an M4, so expect
tens of milliseconds at the defaults, which is fine at load time. The densest settings would
reach the better part of a second, so either keep production params near the defaults or
generate off the UI thread (a web worker, or a Dart isolate).

### Route 1: the Three.js viewer in a WebView

Load the built viewer into a WebView in the Flutter app (the `webview_flutter` plugin, which
wraps WKWebView on iOS and the Chromium-based Android System WebView), and talk to it over a
JavaScript channel: the app sends the island record and the tree density in, and the page
sends taps back.

- Everything that exists is reused as it is. The generator already gives identical meshes in
  JavaScriptCore, the engine behind WKWebView, and in V8, the engine behind Android's
  WebView, and both WebViews have WebGL 2.
- The viewer would need an embed mode without the params panel, the stats panel or the
  compare grid, and with the camera limited to what the app wants.
- A WebView costs startup time and memory on top of Flutter, and putting Flutter widgets over
  it or passing gestures between the two has known rough edges, especially on Android. How
  much of that shows here is unknown until it's tried.
- Loading a Vite build from the app's own assets may need a single-file build or a local
  asset handler, since module scripts don't always load from file URLs. Untested.
- The app and the page each keep their own state, so the island record needs to stay owned
  by the app and be handed to the page, not the other way round.

### Route 2: porting the generator to Dart

`src/generator/` has no dependencies and no DOM or Three.js access, about 1900 lines of code
without comments, and its output is typed arrays that map straight onto `Float32List` and
`Uint32List`.

- **The rng.** mulberry32 and the stream seeding are all 32-bit integer math. On native Dart,
  where ints are 64 bits, keep every value a non-negative int below 2^32 and mask with
  `0xffffffff` after each add and multiply. `Math.imul`'s result is the low 32 bits of the
  product, which a 64-bit multiply keeps intact. Dart compiled to JavaScript would need a
  different approach, but Flutter on a phone is native.
- **Rounding.** Use `floor(x + 0.5)` wherever the JS rounds a value that can be negative,
  since Dart's `round` takes halves away from zero. The hash already does this, and the
  terraces only ever round heights of 0 or more, where the two agree.
- **Iteration order.** The triangulation and the edge flips walk Maps and Sets in insertion
  order, and the order decides which triangles come out. Dart's default `Map` and `Set` are
  insertion ordered too and must stay that way. The generator doesn't sort anything, so
  Dart's sort not being stable never comes up.
- **Math functions.** `sqrt` is exactly rounded everywhere. `sin`, `cos` and `acos` come
  from the platform and can differ in the last bit, as they already do between
  JavaScriptCore and V8. That's what the rounding in the hash allows for.
- **Conformance.** Port `hashMesh` first and check it gives `29530b58` for the tetrahedron in
  its tests, then check the 25 golden islands. Placements and props aren't hashed yet, so a
  hash covering them, rounded the same way, should come before they're ported.

The generator is the smaller half of this route. Drawing the result in Flutter is the open
question, and the options are uncertain:

- **flutter_scene**, the Flutter team's 3D package built on Flutter GPU and Impeller. It was
  experimental and needed a non-stable Flutter channel when last checked. Whether it's ready
  to ship, and whether it does custom vertex colors and instancing, needs checking.
- **Flutter GPU** directly, the lower level API under it. Also experimental, and more work.
- **Community ports of three.js to Dart** (`three_js`, and the older `three_dart`). How well
  they're maintained, and how they perform on phones, is unknown.
- **Filament through thermion.** Mostly aimed at glTF models. Whether it takes generated
  geometry directly is unclear.
- **Native views** (SceneKit or RealityKit on iOS, Filament or SceneView on Android) behind
  platform views. Known to work, but two renderers to build and keep in step.
- **Flutter's own `Canvas.drawVertices`**, projecting on the CPU and sorting back to front.
  No depth buffer, so props would sort wrongly against the ground at times. Probably enough
  for the island alone at around 2600 triangles, but untested.

Most of these load glTF, so writing the island and its props out as an in-memory glTF file
would keep the generator independent of whichever renderer wins. That isn't built yet.

### Which first

The WebView reuses code that's already tested, including on the engine iOS uses, so it's the
quicker way to get islands into the app and measured on real phones. The Dart port is the
cleaner long-term setup, but it hinges on a Flutter 3D option that's still uncertain, and the
golden hashes make it checkable whenever it happens. Both routes keep the same island record,
so starting with one doesn't block the other.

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
