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
import {
  createFlock,
  MAX_BIRDS,
  measureObstacles,
  stepFlock,
} from '../src/viewer/flock'

const SEED_COUNT = 50
// lets the jit settle before anything gets timed
const WARMUP_SEEDS = 20
// flock steps timed, each one a frame's worth at 60 a second, after as many
// again to settle in
const FLOCK_STEPS = 600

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

// one step of the most birds the viewer allows, round a default island and
// its falls. at 60 steps a second it's one a frame
function measureFlock() {
  const seed = 0
  const island = generateIsland(seed, DEFAULT_PARAMS)
  const waterfalls = buildWaterfalls(island, seed, 1)
  let radius = 0
  for (let vertex = 0; vertex < island.terrain.rimVertexCount; vertex++) {
    radius = Math.max(
      radius,
      Math.hypot(
        island.positions[vertex * 3],
        island.positions[vertex * 3 + 2],
      ),
    )
  }
  const flock = createFlock(
    createRng(streamSeed(seed, RNG_STREAMS.birds)),
    MAX_BIRDS,
    { radius, height: Math.max(...island.terrain.heights) },
    measureObstacles(island, waterfalls, island.rivers.length),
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
      const values = samples.map(read).sort((a, b) => a - b)
      const shown = [0.5, 0.95, 1].map((share) =>
        percentile(values, share).toFixed(digits),
      )
      console.log(`  ${label.padEnd(18)}${shown.join(' / ')}`)
    }
  }
  const steps = measureFlock()
  const shown = [0.5, 0.95, 1].map((share) =>
    percentile(steps, share).toFixed(3),
  )
  console.log(`flock of ${MAX_BIRDS}, ${FLOCK_STEPS} steps`)
  console.log(`  ${'step ms'.padEnd(18)}${shown.join(' / ')}`)
}

// nearest rank on values sorted low to high
function percentile(sorted: number[], share: number) {
  const rank = Math.max(Math.ceil(share * sorted.length) - 1, 0)
  return sorted[rank]
}

main()
