import type { IslandMesh } from './island'
import type { MeshArrays } from './mesh'
import { computeVertexNormals } from './normals'
import { createRng, RNG_STREAMS, streamSeed, type Rng } from './random'
import type { River } from './river'
import { riverLevels } from './water'

// world units under the rim where the falls have faded out, and down them
// between rows of vertices
export const FALL_DISTANCE = 6
const ROW_SPACING = 0.25
// shares of the way down where it starts fading, and of its width it's lost
// by the bottom
const FADE_START = 0.4
const THINNING = 0.6
// per fall, and world units in and out from it the cloud reaches where it
// starts fading, twice that at the bottom
const MIST_POINTS = 60
const MIST_DEPTH = 0.3
// world units it runs down the cliff before leaving it, and how far off the
// cliff it keeps while on it
const WALL_DROP = 0.75
const WALL_GAP = 0.05
// world units it swings out from the cliff after leaving it, and how far it
// drops while it does
const SWING_OUT = 0.8
const SWING_DROP = 1.5
// world units sideways past the ribbon's edges that still count when keeping
// it off the island, for the little its middle drifts from row to row
const SPAN_MARGIN = 0.1
// world units it can be pushed off the cliff while still on it before it's
// narrowed, and the shares of the river's width it's narrowed to in turn
const MAX_CLIFF_PUSH = 0.25
const NARROWINGS = [0.75, 0.5]

type FallArrays = Record<'positions' | 'alphas' | 'indices' | 'mist', number[]>

export type Waterfalls = MeshArrays & {
  // one per vertex, from 1 where it leaves the rim to 0 where it's gone
  alphas: Float32Array
  // three per point, round where each fall fades out
  mist: Float32Array
}

// a ribbon hanging off the rim where each river runs out over it, as wide as
// the river there, or undefined with no river or no flow. seed is the
// island's, the mist has a stream of its own
export function buildWaterfalls(
  island: IslandMesh,
  seed: number,
  flow: number,
): Waterfalls | undefined {
  if (island.rivers.length === 0 || flow <= 0) return undefined
  const rng = createRng(streamSeed(seed, RNG_STREAMS.mist))
  const arrays: FallArrays = {
    positions: [],
    alphas: [],
    indices: [],
    mist: [],
  }
  for (const river of island.rivers) addFall(island, river, flow, rng, arrays)
  const positions = new Float32Array(arrays.positions)
  const indices = new Uint32Array(arrays.indices)
  return {
    positions,
    normals: computeVertexNormals(positions, indices),
    indices,
    alphas: new Float32Array(arrays.alphas),
    mist: new Float32Array(arrays.mist),
  }
}

// a pair of vertices per row, either side of the middle along the rim. wound
// to face out from the island
function addFall(
  island: IslandMesh,
  river: River,
  flow: number,
  rng: Rng,
  arrays: FallArrays,
) {
  const { positions, alphas, indices, mist } = arrays
  const rimCount = island.terrain.rimVertexCount
  const outlet = river.path[river.path.length - 1]
  const before = (outlet + rimCount - 1) % rimCount
  const after = (outlet + 1) % rimCount
  const p = island.positions
  const acrossX = p[after * 3] - p[before * 3]
  const acrossZ = p[after * 3 + 2] - p[before * 3 + 2]
  const acrossLength = Math.sqrt(acrossX * acrossX + acrossZ * acrossZ)
  const acrossUnitX = acrossX / acrossLength
  const acrossUnitZ = acrossZ / acrossLength
  const levels = riverLevels(island, river, flow)
  const top = levels[levels.length - 1]
  const cliff = cliffUnder(island, outlet)
  // the middle of the fall a share of the way down it
  function middleAt(share: number) {
    const drop = share * (FALL_DISTANCE + top)
    const out =
      drop <= WALL_DROP
        ? cliff.outAt(top - drop) + WALL_GAP
        : cliff.outAt(top - WALL_DROP) + WALL_GAP + swing(drop - WALL_DROP)
    return { x: cliff.outwardX * out, y: top - drop, z: cliff.outwardZ * out }
  }

  // the cliff under the outlet curves away from a flat ribbon, but the rim
  // and rings either side of it can bulge out past it, and so can ledges and
  // tips further down. each row gets pushed out along the way the ribbon
  // faces until it clears everything between the rows either side of it,
  // and once out it doesn't come back in
  const across = { x: acrossUnitX, z: acrossUnitZ }
  const facing = { x: acrossUnitZ, z: -acrossUnitX }
  const rows = Math.round(FALL_DISTANCE / ROW_SPACING)
  const shares = Array.from({ length: rows + 1 }, (_, row) => row / rows)
  const planned = shares.map(middleAt)
  const heightRanges = triangleHeightRanges(island)
  function placeRows(narrowing: number) {
    const halfWidths = shares.map(
      (share) => (narrowing * river.width * (1 - THINNING * share)) / 2,
    )
    let pushed = 0
    let cliffPush = 0
    const middles = planned.map((middle, row) => {
      const above = Math.max(row - 1, 0)
      const below = Math.min(row + 1, rows)
      const reach = islandReach(island, heightRanges, {
        low: planned[below].y,
        high: planned[above].y,
        middle,
        across,
        span: halfWidths[above] + SPAN_MARGIN,
        facing,
      })
      const ahead = middle.x * facing.x + middle.z * facing.z
      pushed = Math.max(pushed, reach + WALL_GAP - ahead)
      if (top - middle.y <= WALL_DROP) cliffPush = pushed
      return {
        x: middle.x + facing.x * pushed,
        y: middle.y,
        z: middle.z + facing.z * pushed,
      }
    })
    return { halfWidths, middles, cliffPush }
  }
  // a cove round the outlet can close in on a ribbon as wide as the river,
  // and clearing its sides would leave the falls hanging well off the rim
  let placed = placeRows(1)
  for (const narrowing of NARROWINGS) {
    if (placed.cliffPush <= MAX_CLIFF_PUSH) break
    placed = placeRows(narrowing)
  }
  const { halfWidths, middles } = placed

  const first = positions.length / 3
  middles.forEach(({ x, y, z }, row) => {
    const offsetX = acrossUnitX * halfWidths[row]
    const offsetZ = acrossUnitZ * halfWidths[row]
    positions.push(x - offsetX, y, z - offsetZ, x + offsetX, y, z + offsetZ)
    const fade = Math.max((shares[row] - FADE_START) / (1 - FADE_START), 0)
    const alpha = 1 - fade * fade * (3 - 2 * fade)
    alphas.push(alpha, alpha)
  })
  for (let row = 0; row < rows; row++) {
    const left = first + row * 2
    indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2)
  }

  // spreading wider the further down the fade it is
  for (let point = 0; point < MIST_POINTS; point++) {
    const spread = rng.next()
    const along = (FADE_START + (1 - FADE_START) * spread) * rows
    const upper = middles[Math.floor(along)]
    const lower = middles[Math.min(Math.floor(along) + 1, rows)]
    const share = along - Math.floor(along)
    const x = upper.x + (lower.x - upper.x) * share
    const y = upper.y + (lower.y - upper.y) * share
    const z = upper.z + (lower.z - upper.z) * share
    const sideways = rng.range(-1, 1) * halfWidths[0] * (1 + spread)
    const outward = rng.range(-1, 1) * MIST_DEPTH * (1 + spread)
    mist.push(
      x + acrossUnitX * sideways + cliff.outwardX * outward,
      y,
      z + acrossUnitZ * sideways + cliff.outwardZ * outward,
    )
  }
}

type Slab = {
  low: number
  high: number
  middle: { x: number; z: number }
  across: { x: number; z: number }
  span: number
  facing: { x: number; z: number }
}

// how far along facing the island reaches between two heights, counting
// only what's within span of middle along across. each triangle is clipped
// to that box, and being flat its furthest point is a corner of what's left
function islandReach(
  island: IslandMesh,
  heightRanges: Float32Array,
  slab: Slab,
) {
  const { low, high, middle, across, span, facing } = slab
  const { positions, indices } = island
  const bounds = [
    (point: number[]) => point[1] - low,
    (point: number[]) => high - point[1],
    (point: number[]) => span - sideways(point),
    (point: number[]) => span + sideways(point),
  ]
  function sideways(point: number[]) {
    return (point[0] - middle.x) * across.x + (point[2] - middle.z) * across.z
  }
  let furthest = -Infinity
  for (let start = 0; start < indices.length; start += 3) {
    const triangle = start / 3
    if (heightRanges[triangle * 2] > high) continue
    if (heightRanges[triangle * 2 + 1] < low) continue
    let polygon = [0, 1, 2].map((corner) => {
      const vertex = indices[start + corner] * 3
      return [positions[vertex], positions[vertex + 1], positions[vertex + 2]]
    })
    for (const inside of bounds) polygon = clip(polygon, inside)
    for (const point of polygon) {
      furthest = Math.max(furthest, point[0] * facing.x + point[2] * facing.z)
    }
  }
  return furthest
}

// the lowest and highest corner of each triangle, so the ones nowhere near a
// row's heights can be skipped before clipping
function triangleHeightRanges({ positions, indices }: IslandMesh) {
  const ranges = new Float32Array((indices.length / 3) * 2)
  for (let start = 0; start < indices.length; start += 3) {
    const heights = [0, 1, 2].map(
      (corner) => positions[indices[start + corner] * 3 + 1],
    )
    ranges[(start / 3) * 2] = Math.min(...heights)
    ranges[(start / 3) * 2 + 1] = Math.max(...heights)
  }
  return ranges
}

// the part of a convex polygon where inside isn't negative
function clip(polygon: number[][], inside: (point: number[]) => number) {
  const kept: number[][] = []
  polygon.forEach((point, index) => {
    const next = polygon[(index + 1) % polygon.length]
    const here = inside(point)
    const there = inside(next)
    if (here >= 0) kept.push(point)
    if (here < 0 !== there < 0) {
      const share = here / (here - there)
      kept.push(
        point.map((value, axis) => value + (next[axis] - value) * share),
      )
    }
  })
  return kept
}

// the side wall straight down from a rim vertex, through the same point of
// each underside ring, which all lie out along one direction from the
// center. outAt gives how far out along it the wall is at a height
function cliffUnder(island: IslandMesh, rimVertex: number) {
  const { positions, terrain } = island
  const rimCount = terrain.rimVertexCount
  // the tips and the hub after the rings never add up to a whole ring more
  const ringCount = Math.floor(
    (positions.length / 3 - terrain.topVertexCount) / rimCount,
  )
  const profile: { out: number; height: number }[] = []
  for (let level = 0; level <= ringCount; level++) {
    const vertex =
      level === 0
        ? rimVertex
        : terrain.topVertexCount + (level - 1) * rimCount + rimVertex
    const x = positions[vertex * 3]
    const z = positions[vertex * 3 + 2]
    profile.push({
      out: Math.sqrt(x * x + z * z),
      height: positions[vertex * 3 + 1],
    })
  }
  const rimX = positions[rimVertex * 3]
  const rimZ = positions[rimVertex * 3 + 2]

  function outAt(height: number) {
    if (height >= profile[0].height) return profile[0].out
    for (let level = 1; level < profile.length; level++) {
      const upper = profile[level - 1]
      const lower = profile[level]
      if (height < lower.height) continue
      const share = (upper.height - height) / (upper.height - lower.height)
      return upper.out + (lower.out - upper.out) * share
    }
    return profile[profile.length - 1].out
  }

  return {
    outwardX: rimX / profile[0].out,
    outwardZ: rimZ / profile[0].out,
    outAt,
  }
}

// how far out from where it left the cliff it's swung by the time it's
// dropped this much further. it leaves heading straight down and ends up
// falling straight down again, so there's no kink at either end
function swing(drop: number) {
  const share = Math.min(drop / SWING_DROP, 1)
  return SWING_OUT * share * share * (3 - 2 * share)
}
