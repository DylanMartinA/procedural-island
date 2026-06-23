import { nearestOnPolyline } from './channel'
import type { Point2 } from './footprint'
import type { IslandMesh } from './island'
import type { MeshArrays } from './mesh'
import { computeVertexNormals } from './normals'
import type { River } from './river'

// world units over the bed
const WATER_HEIGHT = 0.1

// the rivers' surfaces, or undefined with none. each is the island's own top
// triangles round its river, keeping what's under the water and cut off where
// the ground rises out of it, so the edge follows the banks
export function buildWater(island: IslandMesh): MeshArrays | undefined {
  if (island.rivers.length === 0) return undefined
  const positions: number[] = []
  const indices: number[] = []
  for (const river of island.rivers) {
    addRiverWater(island, river, positions, indices)
  }
  const positionArray = new Float32Array(positions)
  const indexArray = new Uint32Array(indices)
  return {
    positions: positionArray,
    normals: computeVertexNormals(positionArray, indexArray),
    indices: indexArray,
  }
}

function addRiverWater(
  island: IslandMesh,
  river: River,
  positions: number[],
  indices: number[],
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
  const levels = river.path.map((vertex) => heightOf(vertex) + WATER_HEIGHT)
  // how far each top vertex sits over the water, under it when negative.
  // past the banks the ground can drop under the water's level again, so
  // there it counts as at least as far over as it is past them
  const overWater = new Float64Array(vertexCount)
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const { segment, along, distance } = nearestOnPolyline(
      pointOf(vertex),
      middle,
    )
    const level =
      levels[segment] + (levels[segment + 1] - levels[segment]) * along
    overWater[vertex] = Math.max(
      heightOf(vertex) - level,
      distance - river.reach,
    )
  }

  // keyed by top vertex for the wet ones, and past them by the edge a shore
  // point is on, so neighboring triangles share them
  const made = new Map<number, number>()
  function addVertex(key: number, x: number, y: number, z: number) {
    let index = made.get(key)
    if (index === undefined) {
      index = positions.length / 3
      positions.push(x, y, z)
      made.set(key, index)
    }
    return index
  }
  function wetVertex(vertex: number) {
    const { x, y } = pointOf(vertex)
    return addVertex(vertex, x, heightOf(vertex) - overWater[vertex], y)
  }
  // where the ground comes up through the water along an edge
  function shoreVertex(wet: number, dry: number) {
    const share = overWater[wet] / (overWater[wet] - overWater[dry])
    const from = pointOf(wet)
    const to = pointOf(dry)
    const key = vertexCount * (1 + Math.min(wet, dry)) + Math.max(wet, dry)
    return addVertex(
      key,
      from.x + (to.x - from.x) * share,
      heightOf(wet) + (heightOf(dry) - heightOf(wet)) * share,
      from.y + (to.y - from.y) * share,
    )
  }

  for (let triangle = 0; triangle < terrain.topTriangleCount; triangle++) {
    const corners = island.indices.subarray(triangle * 3, triangle * 3 + 3)
    const outline: number[] = []
    for (let corner = 0; corner < 3; corner++) {
      const from = corners[corner]
      const to = corners[(corner + 1) % 3]
      const fromWet = overWater[from] < 0
      if (fromWet) outline.push(wetVertex(from))
      if (fromWet !== overWater[to] < 0) {
        outline.push(fromWet ? shoreVertex(from, to) : shoreVertex(to, from))
      }
    }
    for (let corner = 1; corner + 1 < outline.length; corner++) {
      indices.push(outline[0], outline[corner], outline[corner + 1])
    }
  }
}
