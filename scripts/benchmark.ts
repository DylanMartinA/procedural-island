import { cpus } from 'node:os'
import { generateIsland } from '../src/generator/island'
import {
  DEFAULT_PARAMS,
  PARAM_RANGES,
  type IslandParams,
} from '../src/generator/params'
import { placeOnIsland } from '../src/generator/placement'
import { scatterProps } from '../src/generator/props'
import { createRng, RNG_STREAMS, streamSeed } from '../src/generator/random'
import { buildWater } from '../src/generator/water'
import { buildWaterfalls } from '../src/generator/waterfall'
import { MAX_POPULATION } from '../src/viewer/arrivals'
import { createBirdSim, stepBirdSim } from '../src/viewer/birdSim'
import {
  aroundIsland,
  createFlock,
  MAX_BIRDS,
  measureObstacles,
  MODES,
  stepFlock,
} from '../src/viewer/flock'

const SEED_COUNT = 50
// lets the jit settle before anything gets timed
const WARMUP_SEEDS = 20
// flock steps timed, each one a frame's worth at 60 a second, after as many
// again to settle in
const FLOCK_STEPS = 600
// bird sim steps run to settle in and then timed, a minute and two minutes'
// worth. long enough for birds to come and go and land and take off in it,
// which the flock's ten seconds isn't
const SIM_SETTLE_STEPS = 60 * 60
const SIM_STEPS = 60 * 120
// the viewer's starting camera, which sets how far out birds come and go
const CAMERA = { x: 14, y: 10, z: 14 }

const PARAM_KEYS = Object.keys(PARAM_RANGES) as (keyof IslandParams)[]

function paramsAtEnd(end: 'min' | 'max') {
  const params = { ...DEFAULT_PARAMS }
  for (const key of PARAM_KEYS) params[key] = PARAM_RANGES[key][end]
  return params
}

const PRESETS: { name: string; params: IslandParams }[] = [
  { name: 'defaults', params: DEFAULT_PARAMS },
  { name: 'no rivers', params: { ...DEFAULT_PARAMS, maxRivers: 0 } },
  { name: 'large', params: { ...DEFAULT_PARAMS, footprintRadius: 16 } },
  { name: 'all min', params: paramsAtEnd('min') },
  { name: 'all max', params: paramsAtEnd('max') },
  // the most points the ranges allow, on the biggest island
  {
    name: 'densest',
    params: {
      ...DEFAULT_PARAMS,
      footprintRadius: 16,
      footprintElongation: 3,
      footprintLobeChance: 1,
      footprintLobeSize: 1,
      footprintPoints: 128,
      topPointSpacing: 0.04,
      undersideRingCount: 32,
    },
  },
]

type Sample = {
  terrainMs: number
  placementMs: number
  propsMs: number
  waterMs: number
  waterfallMs: number
  islandTriangles: number
  propCount: number
  propTriangles: number
  rivers: number
  waterTriangles: number
  waterfallTriangles: number
}

function measure(seed: number, params: IslandParams): Sample {
  const started = performance.now()
  const island = generateIsland(seed, params)
  const generated = performance.now()
  const placements = placeOnIsland(island, seed)
  const placed = performance.now()
  const { meshes, props } = scatterProps(island, placements, seed, 1)
  const scattered = performance.now()
  const water = buildWater(island, 1)
  const watered = performance.now()
  const waterfalls = buildWaterfalls(island, seed, 1)
  const fallen = performance.now()
  let propTriangles = 0
  for (const prop of props) {
    propTriangles += meshes[prop.kind][prop.variant].indices.length / 3
  }
  return {
    terrainMs: generated - started,
    placementMs: placed - generated,
    propsMs: scattered - placed,
    waterMs: watered - scattered,
    waterfallMs: fallen - watered,
    islandTriangles: island.indices.length / 3,
    propCount: props.length,
    propTriangles,
    rivers: island.rivers.length,
    waterTriangles: (water?.indices.length ?? 0) / 3,
    waterfallTriangles: (waterfalls?.indices.length ?? 0) / 3,
  }
}

type BirdIsland = ReturnType<typeof findBirdIsland>

// the first default island with a tree for each of the most birds the
// viewer lets one have, so its trees don't hold the population down
function findBirdIsland() {
  for (let seed = 0; ; seed++) {
    const island = generateIsland(seed, DEFAULT_PARAMS)
    const placements = placeOnIsland(island, seed)
    const { perches } = scatterProps(island, placements, seed, 1)
    if (perches.length < MAX_POPULATION) continue
    const waterfalls = buildWaterfalls(island, seed, 1)
    return {
      seed,
      perches,
      around: aroundIsland(island),
      obstacles: measureObstacles(island, waterfalls, island.rivers.length),
    }
  }
}

// one step with every one of the flock's birds flying round the island and
// its falls, the most the bird sim could ever have in the air. at 60 steps a
// second it's one a frame
function measureFlock({ seed, around, obstacles }: BirdIsland) {
  const flock = createFlock(
    createRng(streamSeed(seed, RNG_STREAMS.birds)),
    MAX_BIRDS,
    around,
    obstacles,
  )
  for (let step = 0; step < FLOCK_STEPS; step++) stepFlock(flock)
  const times: number[] = []
  for (let step = 0; step < FLOCK_STEPS; step++) {
    const started = performance.now()
    stepFlock(flock)
    times.push(performance.now() - started)
  }
  return times.sort((a, b) => a - b)
}

// one step of everything the viewer's birds do, perching, landing, taking
// off, coming and going, at the most birds an island can be given. also how
// many of the flock's birds are about each step, round the island or on the
// way in or out
function measureBirdSim(
  { seed, perches, around, obstacles }: BirdIsland,
  activity: number,
) {
  const sim = createBirdSim(
    createRng(streamSeed(seed, RNG_STREAMS.birds)),
    MAX_POPULATION,
    activity,
    around,
    obstacles,
    perches,
  )
  sim.arrivals.viewer = { ...CAMERA }
  for (let step = 0; step < SIM_SETTLE_STEPS; step++) stepBirdSim(sim)
  const times: number[] = []
  const about: number[] = []
  for (let step = 0; step < SIM_STEPS; step++) {
    const started = performance.now()
    stepBirdSim(sim)
    times.push(performance.now() - started)
    about.push(sim.flock.modes.filter((mode) => mode !== MODES.gone).length)
  }
  return {
    times: times.sort((a, b) => a - b),
    about: about.sort((a, b) => a - b),
  }
}

function main() {
  console.log(`${cpus()[0].model}, node ${process.version}`)
  console.log(
    `${SEED_COUNT} seeds per preset, median / 95th percentile / max\n`,
  )
  for (let seed = 0; seed < WARMUP_SEEDS; seed++) {
    measure(seed, DEFAULT_PARAMS)
  }
  const rows: [string, (sample: Sample) => number, number][] = [
    ['terrain ms', (sample) => sample.terrainMs, 1],
    ['placement ms', (sample) => sample.placementMs, 1],
    ['props ms', (sample) => sample.propsMs, 1],
    ['water ms', (sample) => sample.waterMs, 1],
    ['waterfall ms', (sample) => sample.waterfallMs, 1],
    ['island triangles', (sample) => sample.islandTriangles, 0],
    ['props', (sample) => sample.propCount, 0],
    ['prop triangles', (sample) => sample.propTriangles, 0],
    ['rivers', (sample) => sample.rivers, 0],
    ['water triangles', (sample) => sample.waterTriangles, 0],
    ['falls triangles', (sample) => sample.waterfallTriangles, 0],
  ]
  for (const { name, params } of PRESETS) {
    const samples: Sample[] = []
    for (let seed = 0; seed < SEED_COUNT; seed++) {
      samples.push(measure(seed, params))
    }
    console.log(name)
    for (const [label, read, digits] of rows) {
      printRow(
        label,
        samples.map(read).sort((a, b) => a - b),
        digits,
      )
    }
  }
  const birdIsland = findBirdIsland()
  console.log(
    `birds round seed ${birdIsland.seed}, ${birdIsland.perches.length} trees`,
  )
  console.log(`  flock of ${MAX_BIRDS} flying, ${FLOCK_STEPS} steps`)
  printRow('step ms', measureFlock(birdIsland), 3, 4)
  for (const activity of [1, 2]) {
    const { times, about } = measureBirdSim(birdIsland, activity)
    console.log(
      `  population ${MAX_POPULATION}, activity ${activity}, ${SIM_STEPS} steps`,
    )
    printRow('step ms', times, 3, 4)
    printRow('birds about', about, 0, 4)
  }
}

// median, 95th percentile and max
function printRow(label: string, sorted: number[], digits: number, indent = 2) {
  const shown = [0.5, 0.95, 1].map((share) =>
    percentile(sorted, share).toFixed(digits),
  )
  console.log(`${' '.repeat(indent)}${label.padEnd(18)}${shown.join(' / ')}`)
}

// nearest rank on values sorted low to high
function percentile(sorted: number[], share: number) {
  const rank = Math.max(Math.ceil(share * sorted.length) - 1, 0)
  return sorted[rank]
}

main()
