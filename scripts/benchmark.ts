import { cpus } from 'node:os'
import { generateIsland } from '../src/generator/island'
import {
  DEFAULT_PARAMS,
  PARAM_RANGES,
  type IslandParams,
} from '../src/generator/params'
import { placeOnIsland } from '../src/generator/placement'
import { scatterProps } from '../src/generator/props'

const SEED_COUNT = 50
// lets the jit settle before anything gets timed
const WARMUP_SEEDS = 20

const PARAM_KEYS = Object.keys(PARAM_RANGES) as (keyof IslandParams)[]

function paramsAtEnd(end: 'min' | 'max') {
  const params = { ...DEFAULT_PARAMS }
  for (const key of PARAM_KEYS) params[key] = PARAM_RANGES[key][end]
  return params
}

const PRESETS: { name: string; params: IslandParams }[] = [
  { name: 'defaults', params: DEFAULT_PARAMS },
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
  islandTriangles: number
  propCount: number
  propTriangles: number
}

function measure(seed: number, params: IslandParams): Sample {
  const started = performance.now()
  const island = generateIsland(seed, params)
  const generated = performance.now()
  const placements = placeOnIsland(island, seed)
  const placed = performance.now()
  const { meshes, props } = scatterProps(island, placements, seed, 1)
  const scattered = performance.now()
  let propTriangles = 0
  for (const prop of props) {
    propTriangles += meshes[prop.kind][prop.variant].indices.length / 3
  }
  return {
    terrainMs: generated - started,
    placementMs: placed - generated,
    propsMs: scattered - placed,
    islandTriangles: island.indices.length / 3,
    propCount: props.length,
    propTriangles,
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
    ['island triangles', (sample) => sample.islandTriangles, 0],
    ['props', (sample) => sample.propCount, 0],
    ['prop triangles', (sample) => sample.propTriangles, 0],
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
}

// nearest rank on values sorted low to high
function percentile(sorted: number[], share: number) {
  const rank = Math.max(Math.ceil(share * sorted.length) - 1, 0)
  return sorted[rank]
}

main()
