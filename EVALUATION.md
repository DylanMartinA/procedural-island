# Evaluation

How the prototype holds up against the brief's success criteria: whether islands stay valid
across seeds, whether a seed rebuilds the same island, whether islands look like one set, how
fast generation is, and where the approach runs out. Everything here is for generator version 3,
which added rivers, the water in them and waterfalls off the rim. The birds are viewer only and
have sections of their own.

## Validity across seeds

`npm run sweep` generates 1000 islands at the default params, 1000 more with every param
drawn at random from its full range and up to two rivers, and the defaults again with the
water's flow at 0. It places and scatters props on each one at full density, and builds its
water and waterfalls. Every island goes through `validateMesh` (finite values, no collapsed
triangles, every edge on exactly two triangles, consistent winding, positive volume) and the
checks the validator can't make:

- the outline and every underside ring go once round the center without crossing themselves
- each ring sits below the one above it, and reaches past it by under a tenth of the radius
- the top only dips below the rim inside a river's channel and banks, and never more than half
  way down to the first ring
- every river's path ends on the rim and touches it nowhere else, and its bed sits below its
  banks all the way
- the water sits below the banks, and no waterfall passes through any of the island's triangles
- with the flow at 0 there's no water and no falls at all
- no placement sits on a face steeper than its zone allows
- no corner of a prop's base floats above the ground or reaches out past the rim

| batch         | failing | island triangles | rivers | props over all islands | time   |
| ------------- | ------- | ---------------- | ------ | ---------------------- | ------ |
| defaults      | 0       | 2266 to 2992     | 1019   | 44,276                 | 31.3 s |
| random params | 0       | 270 to 10,014    | 927    | 112,207                | 31.1 s |
| dry rivers    | 0       | 2266 to 2992     | 1019   | 44,276                 | 20.0 s |

The first run with rivers found one random-params island where a second river ran along close
to the rim, and what was left of its channel after the stations nearest the rim were dropped
cut across a bend in the outline, leaving a hole. A channel that would cross the outline now
keeps to the river's own path vertices instead, and that island is a test of its own.

The unit tests keep smaller batches of the same checks (50 seeds at the defaults, 50 with
random params, 50 more with rivers on random params, every param at its min and at its max,
every terrace step count), so `npm test` runs in about 15 seconds.

The sweep doesn't check that the top and the underside never pass through each other in
general. The top staying above the rim outside the rivers and the rings staying below it, each
star-shaped around the same axis, is what stands in for that. Where a river does cut under the
rim's level, the notch is held to a share of how far the side wall has dropped by the nearest
top points, and the channel tests check the carved top against the underside directly on
islands with a single ring, where that wall runs furthest in.

## Determinism and reproducibility

All randomness comes from one seeded mulberry32 rng. Placement and props each draw from a
stream of their own, seeded from the island's seed, so changing the terrain params leaves
placements where they were wherever the outline doesn't move, and changing tree density never
moves the props already there.

`GENERATOR_VERSION` covers everything built from a seed and params: the island, its
placements and its props. It gets bumped whenever any of them would come out differently.
Rivers, the mist under the falls and the flock's starting positions each draw from a stream of
their own too, so an island with its rivers off is bit for bit what version 2 built. The
number of rivers is drawn after the first one's source, so an island that gets one river gets
the same one whatever the most allowed is.
An island record (`src/generator/record.ts`) holds the seed, the generator version and the
params, which is what Elaris would store per user. `saveIslandRecord` and `loadIslandRecord`
write and read it as JSON. Loading rejects a record from another generator version, a seed
that isn't a whole number from 0 to 4294967295, and params that are missing, unknown or not
numbers, each with a message saying which, and runs the params through `clampParams`. It also
takes version 2 records, from before rivers, and loads them with `maxRivers` at 0, which
rebuilds exactly the islands version 2 did.

`hashMesh` is a 32-bit FNV-1a hash over the indices and the positions and face colors rounded
to steps of 0.0001, so it only needs integer math and a port can reproduce it exactly. The
golden hash tests pin 25 islands (5 seeds, including 0 and 4294967295, across 5 param sets:
the version 1 defaults, a small smooth island, a large lobed one with several tips, a terraced
one and the densest settings), with the params written out rather than read from
`DEFAULT_PARAMS`, since a stored record keeps its own params and the defaults can change
without a version bump. With rivers off they're still the version 2 hashes, and they also
match when loaded from version 2 records. The same 25 islands with up to two rivers have
hashes of their own. A round trip test saves a record, loads it, regenerates the island and
checks it gets the same hash.

To see how much engines actually differ, `npm run cross-engine` bundles the generator and runs
it under both Node's V8 and the JavaScriptCore shell that ships with macOS (the engine behind
Safari and iOS web views), over 300 islands, half at the defaults and half with random params.
It needs macOS for that shell. On Node 22.12:

- every island's positions, normals, indices, face colors and terrain metadata came out bit
  for bit the same, so every hash matched, and so did the prop meshes
- placements and prop transforms didn't. About 4% of their values differed, by at most
  1.1e-14, from the two engines' `Math.sin` and `Math.acos` disagreeing in the last bit. Every
  zone, prop kind and variant still matched

That still holds at version 3, with up to two rivers carved into most of those islands. The
water and the falls aren't part of that check yet.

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

The water, the falls and the mist were looked at in the browser and read right, rippling down
the river, streaking down the falls and puffing up below them, and so do islands with two
rivers.

## Rivers, water and birds

**Rivers.** An island gets 0 to `maxRivers` rivers, drawn from its seed. Each starts on a high
point well in from the rim and runs downhill to the rim by steepest descent, with hollows
filled so it never gets stuck in one. Its channel is cut into the top: a flat bed that keeps
dropping all the way, banks easing back up to the ground, and a notch where it runs out over
the rim. A second river is routed around the first's channel and banks. Over 100 islands at
the defaults, every island that drew two rivers kept both, with no crossings or shared
outlets. With random params, 12 of 39 islands that drew two lost the second, where it couldn't find a
source and a way to the rim clear of the first.

**Outlet steering.** A river ending at the back of an inlet narrower than itself left its
waterfall hanging well off the cliff, since the falls have to clear the inlet's walls. That
happened on 2 of 100 islands at the defaults, and with random params on 237 of 1000, where
underside rings bulging out past the rim do the same thing. A rim point now can't be an outlet
if the rim or the rings beside it stick out more than 0.25 past it within the river's width,
and the ground right next to one is kept clear too. Afterwards, none of 100 default islands has
falls more than half a unit off their outlet, and 22 of 1000 random-param islands still do. The cost
is that 28 of 1000 random-param islands that drew a river ended up with none, because their
sources couldn't reach an outlet that was clear.

**Water and falls.** The water is the top's own triangles round the river, cut off where the
ground rises out of it, so its edge always meets the banks. It sits halfway from the bed to
the banks at full flow, drops all the way along the river and is gone at a flow of 0, which
makes the flow a growth-stage hook like tree density. The falls hang off each outlet as wide
as the river, run down the cliff a short way, swing out and fade out by 6 units under the rim.
Each row is pushed out until it clears the island, so ledges, bulging rings and tips never
cut through it, and it narrows in coves rather than hanging off them.

**Birds.** A flock of up to 80 gulls flies boids (separation, alignment and cohesion) on a
fixed 60 steps a second, held to a band round the island above its top and steering clear of
the island and the falls. Its starting positions come from a seeded stream, but it lives in
the viewer, not the generator. In a test that holds the flock down against the cliff, past the
ledges and through the falls, no bird got inside either over 1200 steps. The birds now also sit
in the trees and come and go, which the next section covers.

## Bird behavior

The birds sit in the trees, take off and land, and come and go from out of sight, round a
population the island's trees put a ceiling on. It's all viewer code, kept clear of Three.js in
`flock.ts`, `perching.ts` and `arrivals.ts` and stepped together by `birdSim.ts`, so the tests
and the benchmark run it in Node.

**Perching.** Every tree's top is a perch point, handed back by `scatterProps` along with the
props. Half the birds round the island start out sat in the trees, as far as the perches go
round. A sat bird stays 8 to 40 seconds, then climbs out the way it faces and joins the flock
once it's up at the flock's heights. Each sat bird within 3 units of one taking off on its own
has an even chance of following it a moment later and heading off its way, so birds often go
up in small groups. A flying bird looks for a free perch every 10 to 40 seconds, claims it so
no other bird heads for the same one, and comes in to land, slowing as it nears and folding its
wings once it's down. When the tree density changes, birds on trees that are still there stay
put, new trees are free perches, and a bird whose tree went climbs back out, whether it was sat
on it or on its way down.

**Landing.** Landing birds don't use the flock's island avoidance, which takes everything under
the top as solid and would push a bird off any perch. Instead a bird comes in at the bottom of
the flock's band and then down a cone round its perch, two units of height for every unit
across. The flock flies above the island's top, and from anywhere above the cone a straight
line in stays above it, so on most ground nothing has to steer a landing bird off the island.
Checked over 40 islands of each kind, 5 simulated minutes apiece at a population of 30:

| islands                | landings | landing birds below the top                      |
| ---------------------- | -------- | ------------------------------------------------ |
| defaults               | 5261     | none, the closest 0.2 units over it              |
| random params          | 3650     | none, the closest 0.12 units over it             |
| terraced, 2 to 8 steps | 4522     | one bird, by up to 0.08 units for under a second |

The cone doesn't look at the ground, so a tree just under a riser steeper than the cone can
have a bird clip the step's edge on the way in, which is what the terraced one was. Nothing
steers birds round trees either, so one coming in low can pass through another tree's crown.

**Coming and going.** Birds leave and arrive one at a time. A leaving bird is always one in the
flock, never one sat in a tree, and heads straight out from the island's middle, climbing a
little. An arriving bird comes straight in from out of sight at the flock's heights, and once
it's in among the flock it joins it, or half the time goes straight to a free perch. Both
travel at 2.5 units a second and keep clear of the island and its falls on the way. At the
usual activity a target's worth of birds arrives every two minutes, and departures get likelier
with the square of how many birds are round the island, so the two balance at the target and
pull back toward it from either side. At the target a bird stays two minutes on average.
Activity scales both, from no comings and goings at 0 to twice as many at 2. Changing the
population doesn't send birds off or bring them in all at once; the comings and goings drift
to the new number. The sim starts with as many birds already on their way in as the target's
rate would have, so a new island doesn't sit thin waiting for the first of them.

**Population.** The target is the population setting, 12 by default and up to 30, but no more
than the island has trees, so a small or sparse island holds fewer birds whatever it's set to.
At the defaults, 18 of seeds 0 to 19 have the trees for all 12 (they have 11 to 42). Over half
an hour on each of seeds 0 to 2 at the defaults, there were 11.6 to 12.2 birds round the island
on average, 5 to 6 arriving a minute, and about 21 of the flock's 80 birds in use counting the
ones on their way in or out. The population and activity are growth-stage hooks like tree
density and the water's flow: an island could draw more birds as it grows.

**Bare islands.** An island with no trees still gets a target of half a bird, so the odd bird
passes by. Over two hours on each of three bare islands, about one arrived every four minutes,
and there was a bird round the island 12 to 22% of the time. With nowhere to perch, it flies
round until it leaves.

**Fading and the camera.** Birds fade by their distance from the camera, starting at 80 units,
about a third of the way into the viewer's fog, and gone by 120, where the fog would hide 60% of
one. Measured from the island's middle instead, they faded in plain view when the camera was
pulled back. With the camera far enough back that the flock itself is past 80 units, the fade
moves out past the far side of the flock, so birds round the island never fade. Arrivals start
just past where they'd be fully faded, wherever the camera is.

That makes the bird sim camera dependent: where birds come in from, how long they take to get
there and when a leaving one is gone all depend on where the camera is, so moving the camera
changes what the birds do from then on, not only how they look. That's fine for ambient birds,
which already differ between devices with the frame rate. If two players ever had to see the
same birds, the travel distances would have to be fixed in the sim and the fade left to the
renderer.

**Tuning.** Watched in the browser, the population of 12 and the birds' pace looked right as
they were. The change was the fade, which first ran from 150 to 200 units from the camera,
where the fog has all but hidden a bird. Birds flew a long way out before they went, so it was
pulled in to 80 to 120. Over 20 simulated minutes on each of seeds 0 to 9 at the starting
camera, a leaving bird is now gone 33 to 56 seconds after it sets off (43 median), where at 150
to 200 it took 65 to 88 (76 median), and an arrival reaches the flock in about 52 seconds
rather than 84.

## Performance

`npm run benchmark`, on an Apple M4 with 16 GB and Node 22.12. 50 seeds per preset after a
warmup: terrain is `generateIsland`, placement `placeOnIsland`, props `scatterProps` at full
density, water `buildWater` and falls `buildWaterfalls`, both at full flow. Each cell is the
median, then the 95th percentile, then the max.

All of these were measured in one session. The machine ran about half as fast as when the
first edition of this table was made: the version 2 code itself took 8.5 ms at the defaults,
where it had taken 4.2 ms then. Compare numbers within this table, not with older ones.

| preset    | terrain ms            | placement ms       | props ms        | water ms        | falls ms           | island triangles      | props           | rivers    |
| --------- | --------------------- | ------------------ | --------------- | --------------- | ------------------ | --------------------- | --------------- | --------- |
| defaults  | 16.3 / 24.0 / 24.4    | 1.6 / 2.1 / 2.2    | 0.8 / 1.1 / 1.3 | 0.6 / 1.1 / 1.3 | 8.7 / 18.1 / 19.3  | 2604 / 2812 / 2840    | 40 / 69 / 70    | 2 / 2 / 2 |
| no rivers | 8.6 / 11.5 / 11.9     | 1.5 / 1.9 / 2.1    | 0.8 / 1.0 / 1.1 | none            | none               | 2610 / 2830 / 2844    | 53 / 71 / 76    | 0 / 0 / 0 |
| large     | 15.8 / 23.0 / 24.9    | 7.6 / 9.5 / 12.2   | 1.9 / 2.4 / 2.5 | 0.5 / 1.2 / 1.2 | 8.0 / 16.0 / 22.3  | 2606 / 2822 / 2850    | 417 / 578 / 618 | 2 / 2 / 2 |
| all min   | 63.0 / 73.1 / 93.9    | 1.7 / 2.1 / 3.5    | 1.7 / 2.1 / 2.5 | none            | none               | 3178 / 3192 / 3196    | 4 / 5 / 6       | 0 / 0 / 0 |
| all max   | 5.5 / 8.4 / 10.6      | 14.1 / 16.6 / 17.6 | 0.5 / 1.3 / 1.6 | 0.0 / 0.3 / 0.4 | 0.0 / 10.2 / 24.7  | 8462 / 8500 / 8500    | 63 / 242 / 367  | 0 / 1 / 1 |
| densest   | 298.3 / 429.2 / 497.9 | 14.9 / 18.4 / 19.2 | 4.6 / 6.2 / 7.4 | 1.9 / 3.6 / 4.6 | 21.5 / 31.5 / 43.2 | 13176 / 14094 / 14492 | 560 / 709 / 733 | 2 / 2 / 2 |

No rivers is the defaults with `maxRivers` at 0. Large is the defaults at radius 16. Densest
is radius 16, stretched and lobed as far as the ranges go, with 128 outline points, a point
spacing of 0.04 and 32 underside rings. All min has no rivers since `maxRivers` is 0 there.

- At the defaults, an island with its placements, props, water and falls takes about 28 ms.
- Rivers roughly double terrain time, since the top gets triangulated again round the
  channels. Most of terrain time is the Delaunay triangulation, which checks every triangle
  against every new point. That's fine at the default 400 to 650 points, but the all min and
  densest presets, with 1500 to 3200, take 60 to 300 ms here, the densest twice over with its
  rivers.
- The falls cost more than the water. Each row of each fall clips the island's triangles near
  its height to find how far out to push, and a fall in a cove gets built again narrower.
- Placement and props go through a grid over the top's triangles, so they stay a few
  milliseconds even on the biggest islands.
- Prop count follows the island's area, since placements are a fixed world unit apart. A
  radius 16 island at full density carries about 400 to 600 props, and rivers take some of
  the ground they would have had.
- The birds were timed in a later session, with the machine back to full speed (the densest
  preset's terrain took 148 ms median there, against 298 ms in the table), so their numbers
  compare with each other, not with the table's. The benchmark runs them round the first
  default island with trees for 30 birds, seed 3 with 35. One step of the whole bird sim, at a
  population of 30 and the starting camera, takes 0.036 ms median and 0.044 ms at the 95th
  percentile, with about 50 of the flock's 80 birds in use. At twice the usual activity, with
  more of them on their way in or out, it's 0.058 and 0.068 ms, with about 71 in use and up
  to 78. All 80 flying in the flock at once, the most it could ever have in the air, takes
  0.086 and 0.089 ms. At 60 steps a second that's one step a frame.

The viewer gives every face its own three vertices so the face colors don't blend, so a
default island is about 7800 vertices and 280 KB of positions, normals and colors on the GPU.
The props are one instanced mesh per variant, the water, falls and mist one draw each, and the
flock one instanced mesh, so an island with everything on is at most 11 draw calls. The
production build is 641 KB of JavaScript, 166 KB gzipped, almost all of it three.js.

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

Generation runs once when an island loads, again for the props only when the tree density
changes and for the water and falls only when the flow does, not per frame. A phone runs JavaScript several times slower than an M4, so expect
tens of milliseconds at the defaults, which is fine at load time. The densest settings would
reach the better part of a second, so either keep production params near the defaults or
generate off the UI thread (a web worker, or a Dart isolate).

### Water and birds on a phone

- **Overdraw.** The water surface, the falls and the mist are all transparent and drawn after
  everything else, with the falls double sided so they show from behind through the gap at
  the cliff. Up close a fall can cover a large share of the screen, and a pixel there can be
  blended three or four times over: the falls' two sides, the mist in front and the water at
  the top. Phones are usually limited by fill rate before triangles, so this is the first
  thing to watch. Fewer mist points, alpha tested falls, or fading the falls out sooner when
  the camera is close would all cut it.
- **Triangles and draws.** The water adds a few hundred triangles per island and each fall 48,
  next to an island of about 2600. Water, falls, mist and birds are four draw calls on top of
  the island's seven.
- **The birds.** Every flying bird checks every other flying bird each step, so that part
  grows with the square of how many are in the flock. Perching, landing and the comings and
  goings are one pass over the birds each, and birds on their way in or out skip the flocking
  but still steer clear of the island. The whole sim at a population of 30 takes 0.04 to
  0.06 ms a step on an M4, so probably a few tenths of a millisecond on a mid-range phone, at
  one step a frame. The flap and the wing fold are done on the GPU, and each frame uploads 80
  instance matrices and a fold and a fade for each bird. The birds are drawn blended so they
  can fade, but they're small on screen next to the falls and the mist.
- **Animation.** The ripples move the water's few hundred vertices on the CPU each frame, and
  the streaks and mist rewrite a few hundred alphas and positions. Cheap, but they could move
  into shaders like the flap if a phone needs the time back.
- **Dart.** The bird sim, the water animation and the bird mesh's flap would all need porting
  along with the generator for route 2. The bird mesh and the water are generator output and
  covered by the same rules; the bird sim and the animations are viewer code, about 1000 lines
  without comments, 700 of them the bird sim.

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

`src/generator/` has no dependencies and no DOM or Three.js access, about 3100 lines of code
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
- **Placement.** Zones come from slope, height and distance to the edge, and anything in a
  river or on its banks is in a river zone that takes nothing. There's no notion of paths,
  clearings or anything placed by hand, and props are two kinds with three variants each, with
  no lower detail versions for distance.
- **Rivers.** At most two, each running alone from its source to the rim, with no tributaries,
  lakes or deltas. Hairpins tighter than the channel's width get cut off. With random params,
  a second river can't always find a way round the first, and a few islands lose their rivers
  to inlets they can't get out past. Neither happened at the defaults.
- **Falls.** At the defaults they all hang off their outlets, but with random params about 2%
  still hang more than half a unit off the cliff, where the underside's rings bulge out past
  the rim more than the outlet check looks for.
- **Water.** It's the top's own triangles, so its edge is only as fine as the triangulation.
  The ripples, the streaks down the falls and the mist's drift are viewer animation, not
  generator output.
- **Birds.** The birds are viewer only. They start from a seeded stream and step at a fixed
  rate, but how many steps they've taken by a given moment depends on the frame rate, and
  where they come and go depends on the camera, so two devices won't show the same birds in
  the same places. The flock steers round the widest the island reaches at each height, so it
  keeps further off stretched islands than it needs to. Landing birds don't steer round
  anything, and rely on the glide cone staying over the ground, which a steep riser right by a
  tree can break. With the population and activity both at their most, all 80 of the flock's
  birds are in use 5 to 8% of the time, mostly on their way in or out, and an arrival waits
  for one to come free, so the population sits a little under 30.
- **Measurements.** All timings are desktop V8. Nothing has been run on a phone yet.
