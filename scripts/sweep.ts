import type { Point2 } from '../src/generator/footprint'
import { generateIsland, type IslandMesh } from '../src/generator/island'
import {
  clampParams,
  DEFAULT_PARAMS,
  PARAM_RANGES,
  type IslandParams,
} from '../src/generator/params'
import { createRng, type Rng } from '../src/generator/random'
import { validateMesh } from '../src/generator/validate'

const SEED_COUNT = 1000
const RANDOM_PARAMS_SEED = 1
// as a share of the rim's radius at the same point. the same bound the
// underside tests use
const MAX_RING_POKE_OUT = 0.1
const SHOWN_FAILURES = 10

const PARAM_KEYS = Object.keys(PARAM_RANGES) as (keyof IslandParams)[]

type Failure = { seed: number; params: IslandParams; problems: string[] }

function main() {
  const pick = createRng(RANDOM_PARAMS_SEED)
  const batches = [
    { name: 'defaults', paramsFor: () => DEFAULT_PARAMS },
    { name: 'random params', paramsFor: () => randomParams(pick) },
  ]
  let failed = false
  for (const { name, paramsFor } of batches) {
    const started = performance.now()
    const failures: Failure[] = []
    let fewestTriangles = Infinity
    let mostTriangles = 0
    for (let seed = 0; seed < SEED_COUNT; seed++) {
      const params = paramsFor()
      const island = generateIsland(seed, params)
      const triangles = island.indices.length / 3
      fewestTriangles = Math.min(fewestTriangles, triangles)
      mostTriangles = Math.max(mostTriangles, triangles)
      const problems = checkIsland(island, params)
      if (problems.length > 0) failures.push({ seed, params, problems })
    }
    const seconds = (performance.now() - started) / 1000
    console.log(
      `${name}: ${SEED_COUNT} seeds, ${failures.length} failing, ` +
        `${fewestTriangles} to ${mostTriangles} triangles, ${seconds.toFixed(1)}s`,
    )
    for (const failure of failures.slice(0, SHOWN_FAILURES)) {
      printFailure(failure)
    }
    if (failures.length > 0) failed = true
  }
  if (failed) process.exitCode = 1
}

function checkIsland(island: IslandMesh, params: IslandParams) {
  return [
    ...validateMesh(island),
    ...checkOutline(island),
    ...checkTopAboveRim(island),
    ...checkRings(island, clampParams(params).undersideRingCount),
  ]
}

function checkOutline(island: IslandMesh) {
  const rim = ringAt(island, 0)
  return windsOnce(rim) ? [] : ['outline is not star-shaped around the center']
}

function checkTopAboveRim(island: IslandMesh) {
  const lowest = Math.min(...island.terrain.heights)
  return lowest < 0 ? [`top dips to ${lowest}, below the rim at 0`] : []
}

// the rim's vertices are the first of the top's, and the underside rings
// follow straight after the top
function checkRings(island: IslandMesh, ringCount: number) {
  const { topVertexCount } = island.terrain
  const rim = ringAt(island, 0)
  const problems: string[] = []
  let above = rim
  let aboveHeight = 0
  for (let ring = 0; ring < ringCount; ring++) {
    const start = topVertexCount + ring * rim.length
    const points = ringAt(island, start)
    const height = island.positions[start * 3 + 1]
    if (!windsOnce(points)) problems.push(`ring ${ring} crosses itself`)
    if (height >= aboveHeight) {
      problems.push(`ring ${ring} is not below the ring above it`)
    }
    const pokeOut = Math.max(
      ...points.map(
        (point, index) =>
          (length(point) - length(above[index])) / length(rim[index]),
      ),
    )
    if (pokeOut > MAX_RING_POKE_OUT) {
      problems.push(
        `ring ${ring} reaches ${pokeOut.toFixed(3)} of the radius past the ring above`,
      )
    }
    above = points
    aboveHeight = height
  }
  return problems
}

function ringAt(island: IslandMesh, start: number) {
  const points: Point2[] = []
  for (let point = 0; point < island.terrain.rimVertexCount; point++) {
    const vertex = (start + point) * 3
    points.push({
      x: island.positions[vertex],
      y: island.positions[vertex + 2],
    })
  }
  return points
}

// one radius per angle: every step goes counter-clockwise round the center by
// under half a turn, and they add up to exactly one turn
function windsOnce(ring: Point2[]) {
  let turned = 0
  for (let index = 0; index < ring.length; index++) {
    const point = ring[index]
    const next = ring[(index + 1) % ring.length]
    const step = Math.atan2(
      point.x * next.y - point.y * next.x,
      point.x * next.x + point.y * next.y,
    )
    if (step <= 0 || step >= Math.PI) return false
    turned += step
  }
  return Math.abs(turned - Math.PI * 2) < 1e-6
}

function length(point: Point2) {
  return Math.sqrt(point.x * point.x + point.y * point.y)
}

function randomParams(rng: Rng) {
  const params = { ...DEFAULT_PARAMS }
  for (const key of PARAM_KEYS) {
    const { min, max, integer } = PARAM_RANGES[key]
    params[key] = integer ? rng.int(min, max) : rng.range(min, max)
  }
  return params
}

function printFailure({ seed, params, problems }: Failure) {
  console.log(`  seed ${seed}: ${problems[0]}`)
  if (problems.length > 1) console.log(`    and ${problems.length - 1} more`)
  if (params !== DEFAULT_PARAMS) console.log(`    ${JSON.stringify(params)}`)
}

main()
