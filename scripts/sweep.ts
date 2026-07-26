import { nearestOnPolyline } from '../src/generator/channel'
import type { Point2 } from '../src/generator/footprint'
import { generateIsland, type IslandMesh } from '../src/generator/island'
import {
  clampParams,
  DEFAULT_PARAMS,
  PARAM_RANGES,
  type IslandParams,
} from '../src/generator/params'
import { placeOnIsland, type Placement } from '../src/generator/placement'
import { scatterProps, type Prop, type PropSet } from '../src/generator/props'
import { createRng, type Rng } from '../src/generator/random'
import { validateMesh } from '../src/generator/validate'
import { blendAlongPath, buildWater } from '../src/generator/water'
import { buildWaterfalls, type Waterfalls } from '../src/generator/waterfall'
import { ZONE_LIMITS, type Zone } from '../src/generator/zones'

const SEED_COUNT = 1000
const RANDOM_PARAMS_SEED = 1
// as a share of the rim's radius at the same point. the same bound the
// underside tests use
const MAX_RING_POKE_OUT = 0.1
const STEEPEST_FACE: Partial<Record<Zone, number>> = {
  open: ZONE_LIMITS.rockySlope,
  rocky: ZONE_LIMITS.steepSlope,
}
// float32 rounding on the ground and the sunk position
const FLOAT_TOLERANCE = 1e-6
const SHOWN_FAILURES = 10

const PARAM_KEYS = Object.keys(PARAM_RANGES) as (keyof IslandParams)[]

type Failure = { seed: number; params: IslandParams; problems: string[] }

function main() {
  const pick = createRng(RANDOM_PARAMS_SEED)
  // as many rivers as can be had, and once over with them dry
  const batches = [
    { name: 'defaults', paramsFor: () => DEFAULT_PARAMS, flow: 1 },
    {
      name: 'random params',
      paramsFor: () => ({ ...randomParams(pick), maxRivers: 2 }),
      flow: 1,
    },
    { name: 'dry rivers', paramsFor: () => DEFAULT_PARAMS, flow: 0 },
  ]
  let failed = false
  for (const { name, paramsFor, flow } of batches) {
    const started = performance.now()
    const failures: Failure[] = []
    let fewestTriangles = Infinity
    let mostTriangles = 0
    let propCount = 0
    let riverCount = 0
    for (let seed = 0; seed < SEED_COUNT; seed++) {
      const params = paramsFor()
      const island = generateIsland(seed, params)
      const triangles = island.indices.length / 3
      fewestTriangles = Math.min(fewestTriangles, triangles)
      mostTriangles = Math.max(mostTriangles, triangles)
      riverCount += island.rivers.length
      const placements = placeOnIsland(island, seed)
      const propSet = scatterProps(island, placements, seed, 1)
      propCount += propSet.props.length
      const problems = [
        ...checkIsland(island, params),
        ...checkRivers(island, seed, flow),
        ...checkPlacements(placements),
        ...checkProps(island, propSet),
      ]
      if (problems.length > 0) failures.push({ seed, params, problems })
    }
    const seconds = (performance.now() - started) / 1000
    console.log(
      `${name}: ${SEED_COUNT} seeds, ${failures.length} failing, ` +
        `${fewestTriangles} to ${mostTriangles} triangles, ` +
        `${riverCount} rivers, ${propCount} props, ${seconds.toFixed(1)}s`,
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

// only a river cuts under the rim's level, in its channel and the notch it
// runs out through, and never so far as half way to the first ring
function checkTopAboveRim(island: IslandMesh) {
  const { positions, terrain } = island
  const firstRing = -positions[terrain.topVertexCount * 3 + 1]
  const rivers = island.rivers.map(({ path, reach }) => ({
    middle: path.map((vertex) => pointOf(island, vertex)),
    reach,
  }))
  const problems: string[] = []
  terrain.heights.forEach((height, vertex) => {
    if (height >= 0) return
    const point = pointOf(island, vertex)
    const inRiver = rivers.some(
      ({ middle, reach }) => nearestOnPolyline(point, middle).distance < reach,
    )
    if (!inRiver) problems.push(`top dips to ${height} away from any river`)
    else if (height < -firstRing / 2 - FLOAT_TOLERANCE) {
      problems.push(`a river cuts the top to ${height}, past its notch's limit`)
    }
  })
  return problems
}

function pointOf(island: IslandMesh, vertex: number): Point2 {
  return {
    x: island.positions[vertex * 3],
    y: island.positions[vertex * 3 + 2],
  }
}

// each path runs out on the rim, its bed stays under its banks, the water
// does too, and the falls hang clear of the island. with no flow there's no
// water and no falls at all
function checkRivers(island: IslandMesh, seed: number, flow: number) {
  const problems: string[] = []
  const { rimVertexCount } = island.terrain
  island.rivers.forEach(({ path, banks }, river) => {
    path.forEach((vertex, step) => {
      const last = step === path.length - 1
      if (last !== vertex < rimVertexCount) {
        problems.push(`river ${river} touches the rim at step ${step}`)
      }
      const bed = island.positions[vertex * 3 + 1]
      if (bed >= banks[step]) {
        problems.push(
          `river ${river}'s bed at step ${step} isn't under its banks`,
        )
      }
    })
  })
  const water = buildWater(island, flow)
  const waterfalls = buildWaterfalls(island, seed, flow)
  if (flow === 0 || island.rivers.length === 0) {
    if (water !== undefined || waterfalls !== undefined) {
      problems.push('there is water with no river or no flow')
    }
    return problems
  }
  const middles = island.rivers.map(({ path, banks }) => ({
    middle: path.map((vertex) => pointOf(island, vertex)),
    banks,
  }))
  const { positions } = water!
  for (let vertex = 0; vertex < positions.length / 3; vertex++) {
    const point = { x: positions[vertex * 3], y: positions[vertex * 3 + 2] }
    // the river the water belongs to, the others are well away
    const { middle, banks } = middles.reduce((nearest, river) =>
      nearestOnPolyline(point, river.middle).distance <
      nearestOnPolyline(point, nearest.middle).distance
        ? river
        : nearest,
    )
    if (positions[vertex * 3 + 1] >= blendAlongPath(middle, banks, point)) {
      problems.push(`water vertex ${vertex} is up over the banks`)
      break
    }
  }
  if (fallsCrossIsland(island, waterfalls!)) {
    problems.push('a waterfall cuts through the island')
  }
  return problems
}

type Vec = [number, number, number]

// an edge of either through the other's triangles, with a box round the
// falls to skip most of the island
function fallsCrossIsland(island: IslandMesh, waterfalls: Waterfalls) {
  const falls = trianglesOf(waterfalls.positions, waterfalls.indices)
  const low = [0, 1, 2].map((axis) =>
    Math.min(...falls.flat().map((point) => point[axis])),
  )
  const high = [0, 1, 2].map((axis) =>
    Math.max(...falls.flat().map((point) => point[axis])),
  )
  return trianglesOf(island.positions, island.indices).some((triangle) => {
    const outside = [0, 1, 2].some(
      (axis) =>
        Math.max(...triangle.map((point) => point[axis])) < low[axis] ||
        Math.min(...triangle.map((point) => point[axis])) > high[axis],
    )
    if (outside) return false
    return falls.some((fall) =>
      [0, 1, 2].some(
        (edge) =>
          segmentCrosses(fall[edge], fall[(edge + 1) % 3], triangle) ||
          segmentCrosses(triangle[edge], triangle[(edge + 1) % 3], fall),
      ),
    )
  })
}

function trianglesOf(positions: Float32Array, indices: Uint32Array) {
  const triangles: Vec[][] = []
  for (let start = 0; start < indices.length; start += 3) {
    triangles.push(
      [0, 1, 2].map((corner): Vec => {
        const vertex = indices[start + corner] * 3
        return [positions[vertex], positions[vertex + 1], positions[vertex + 2]]
      }),
    )
  }
  return triangles
}

// moller-trumbore, with the segment and the triangle both open so touching
// doesn't count
function segmentCrosses(from: Vec, to: Vec, [a, b, c]: Vec[]) {
  const direction = subtract(to, from)
  const edgeB = subtract(b, a)
  const edgeC = subtract(c, a)
  const normal = cross(direction, edgeC)
  const determinant = dot(edgeB, normal)
  if (Math.abs(determinant) < 1e-12) return false
  const offset = subtract(from, a)
  const u = dot(offset, normal) / determinant
  if (u <= 1e-9 || u >= 1 - 1e-9) return false
  const turned = cross(offset, edgeB)
  const v = dot(direction, turned) / determinant
  if (v <= 1e-9 || u + v >= 1 - 1e-9) return false
  const along = dot(edgeC, turned) / determinant
  return along > 1e-9 && along < 1 - 1e-9
}

function subtract(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: Vec, b: Vec): Vec {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

function dot(a: Vec, b: Vec) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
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

function checkPlacements(placements: Placement[]) {
  const problems: string[] = []
  placements.forEach(({ normal, zone }, index) => {
    const steepest = STEEPEST_FACE[zone]
    const slope = (Math.acos(normal.y) * 180) / Math.PI
    if (steepest === undefined || slope <= steepest) return
    problems.push(
      `placement ${index} is ${zone} ground on a ${slope.toFixed(1)} degree face`,
    )
  })
  return problems
}

// every corner of a prop's flat base has to be on or under the top
function checkProps(island: IslandMesh, { meshes, props }: PropSet) {
  const problems: string[] = []
  props.forEach((prop, index) => {
    const { positions } = meshes[prop.kind][prop.variant]
    for (let vertex = 0; vertex < positions.length; vertex += 3) {
      if (positions[vertex + 1] !== 0) continue
      const corner = placeBaseCorner(
        positions[vertex],
        positions[vertex + 2],
        prop,
      )
      const ground = groundUnder(island, corner.x, corner.z)
      if (ground === undefined) {
        problems.push(`${prop.kind} ${index} reaches out past the rim`)
        return
      }
      if (corner.y > ground + FLOAT_TOLERANCE) {
        const gap = (corner.y - ground).toFixed(4)
        problems.push(`${prop.kind} ${index} floats ${gap} above the ground`)
        return
      }
    }
  })
  return problems
}

// scaled, turned by yaw round y, then tipped over by the shortest turn that
// takes y onto up. a rotation matrix rather than props.ts's way, so the two
// can't share a mistake. the base has no height, so only two columns matter
function placeBaseCorner(x: number, z: number, prop: Prop) {
  const { position, up, yaw, scale } = prop
  const turnedX = (x * Math.cos(yaw) + z * Math.sin(yaw)) * scale
  const turnedZ = (z * Math.cos(yaw) - x * Math.sin(yaw)) * scale
  const sine = Math.sqrt(up.x * up.x + up.z * up.z)
  // the unit axis along y cross up. upright props have none and don't turn
  const axisX = sine === 0 ? 0 : up.z / sine
  const axisZ = sine === 0 ? 0 : -up.x / sine
  const cosine = up.y
  const spare = 1 - cosine
  return {
    x:
      position.x +
      (cosine + axisX * axisX * spare) * turnedX +
      axisX * axisZ * spare * turnedZ,
    y: position.y + sine * (axisZ * turnedX - axisX * turnedZ),
    z:
      position.z +
      axisX * axisZ * spare * turnedX +
      (cosine + axisZ * axisZ * spare) * turnedZ,
  }
}

// the top's height under a point, or undefined off the top. its own search,
// rather than placement.ts's heightAt, which reaches past the rim
function groundUnder(island: IslandMesh, x: number, z: number) {
  const { positions, indices, terrain } = island
  for (let start = 0; start < terrain.topTriangleCount * 3; start += 3) {
    const a = indices[start] * 3
    const b = indices[start + 1] * 3
    const c = indices[start + 2] * 3
    const aX = positions[a] - x
    const aZ = positions[a + 2] - z
    const bX = positions[b] - x
    const bZ = positions[b + 2] - z
    const cX = positions[c] - x
    const cZ = positions[c + 2] - z
    const weightA = bX * cZ - bZ * cX
    const weightB = cX * aZ - cZ * aX
    const weightC = aX * bZ - aZ * bX
    const area = weightA + weightB + weightC
    const outside = [weightA, weightB, weightC].some(
      (weight) => weight / area < -1e-9,
    )
    if (outside) continue
    return (
      (positions[a + 1] * weightA +
        positions[b + 1] * weightB +
        positions[c + 1] * weightC) /
      area
    )
  }
  return undefined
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
