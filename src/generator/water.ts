import { distance, nearestOnPolyline } from './channel'
import type { Point2 } from './footprint'
import type { IslandMesh } from './island'
import type { MeshArrays } from './mesh'
import { computeVertexNormals } from './normals'
import type { River } from './river'

// of the way from the bed up to the banks at full flow
const WATER_SHARE = 0.5
// halvings of an edge when finding the shore on it
const SHORE_STEPS = 24

export type Water = MeshArrays & {
  // one per vertex, world units down its river from the source
  distances: Float32Array
}

// flow 0 is a dry bed with no water, 1 is full. a growth hook like treeDensity
export function buildWater(
  island: IslandMesh,
  flow: number,
): Water | undefined {
  if (island.rivers.length === 0 || flow <= 0) return undefined
  const arrays: WaterArrays = { positions: [], indices: [], distances: [] }
  for (const river of island.rivers) {
    const levels = riverLevels(island, river, flow)
    addRiverWater(island, river, levels, arrays)
  }
  const positions = new Float32Array(arrays.positions)
  const indices = new Uint32Array(arrays.indices)
  return {
    positions,
    normals: computeVertexNormals(positions, indices),
    indices,
    distances: new Float32Array(arrays.distances),
  }
}

type WaterArrays = Record<'positions' | 'indices' | 'distances', number[]>

function addRiverWater(
  island: IslandMesh,
  river: River,
  levels: number[],
  { positions, indices, distances }: WaterArrays,
) {
  const { terrain } = island
  const vertexCount = terrain.topVertexCount
  function pointOf(vertex: number): Point2 {
    return {
      x: island.positions[vertex * 3],
      y: island.positions[vertex * 3 + 2],
    }
  }
  function heightOf(vertex: number) {
    return island.positions[vertex * 3 + 1]
  }

  const middle = river.path.map(pointOf)
  const fromSource = [0]
  for (let index = 1; index < middle.length; index++) {
    const step = distance(middle[index - 1], middle[index])
    fromSource.push(fromSource[index - 1] + step)
  }
  // past the banks, ground is at least as far over it as it is past them
  function waterAt(point: Point2, ground: number) {
    const level = blendAlongPath(middle, levels, point)
    const { distance } = nearestOnPolyline(point, middle)
    return { level, over: Math.max(ground - level, distance - river.reach) }
  }
  const water = Array.from({ length: vertexCount }, (_, vertex) =>
    waterAt(pointOf(vertex), heightOf(vertex)),
  )

  // keyed by top vertex, or by edge for shore points, so neighbors share them
  const made = new Map<number, number>()
  function addVertex(key: number, x: number, y: number, z: number) {
    const index = positions.length / 3
    positions.push(x, y, z)
    const { segment, along } = nearestOnPolyline({ x, y: z }, middle)
    const start = fromSource[segment]
    distances.push(start + (fromSource[segment + 1] - start) * along)
    made.set(key, index)
    return index
  }
  function wetVertex(vertex: number) {
    const known = made.get(vertex)
    if (known !== undefined) return known
    const { x, y } = pointOf(vertex)
    return addVertex(vertex, x, water[vertex].level, y)
  }
  // searched for along the edge, since the level changes along the river
  function shoreVertex(wet: number, dry: number) {
    const key = vertexCount * (1 + Math.min(wet, dry)) + Math.max(wet, dry)
    const known = made.get(key)
    if (known !== undefined) return known
    const from = pointOf(wet)
    const to = pointOf(dry)
    function pointAlong(share: number) {
      return {
        x: from.x + (to.x - from.x) * share,
        y: from.y + (to.y - from.y) * share,
      }
    }
    let wetShare = 0
    let dryShare = 1
    for (let step = 0; step < SHORE_STEPS; step++) {
      const share = (wetShare + dryShare) / 2
      const ground = heightOf(wet) + (heightOf(dry) - heightOf(wet)) * share
      if (waterAt(pointAlong(share), ground).over < 0) wetShare = share
      else dryShare = share
    }
    const shore = pointAlong(dryShare)
    return addVertex(key, shore.x, waterAt(shore, 0).level, shore.y)
  }

  for (let triangle = 0; triangle < terrain.topTriangleCount; triangle++) {
    const corners = island.indices.subarray(triangle * 3, triangle * 3 + 3)
    const outline: number[] = []
    for (let corner = 0; corner < 3; corner++) {
      const from = corners[corner]
      const to = corners[(corner + 1) % 3]
      const fromWet = water[from].over < 0
      if (fromWet) outline.push(wetVertex(from))
      if (fromWet !== water[to].over < 0) {
        outline.push(fromWet ? shoreVertex(from, to) : shoreVertex(to, from))
      }
    }
    for (let corner = 1; corner + 1 < outline.length; corner++) {
      indices.push(outline[0], outline[corner], outline[corner + 1])
    }
  }
}

// drops at least half as much as the bed each step, since banks can rise faster
export function riverLevels(island: IslandMesh, river: River, flow: number) {
  const share = WATER_SHARE * Math.min(flow, 1)
  const beds = river.path.map((vertex) => island.positions[vertex * 3 + 1])
  const banks = river.banks
  const levels: number[] = []
  beds.forEach((bed, index) => {
    const level = bed + share * (banks[index] - bed)
    if (index === 0) {
      levels.push(level)
      return
    }
    const dropped = levels[index - 1] - (beds[index - 1] - bed) / 2
    levels.push(Math.min(level, dropped))
  })
  return levels
}

// weighted by closeness, since the nearest stretch alone jumped at bends
export function blendAlongPath(
  middle: Point2[],
  values: number[],
  point: Point2,
) {
  let blended = 0
  let totalWeight = 0
  for (let index = 0; index < middle.length; index++) {
    const offsetX = middle[index].x - point.x
    const offsetY = middle[index].y - point.y
    const squared = offsetX * offsetX + offsetY * offsetY
    if (squared === 0) return values[index]
    const weight = 1 / (squared * squared)
    blended += weight * values[index]
    totalWeight += weight
  }
  return blended / totalWeight
}
