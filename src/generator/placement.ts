import { nearestOnPolyline } from './channel'
import type { Point2 } from './footprint'
import type { IslandMesh } from './island'
import { poissonDisk } from './poisson'
import { createRng, RNG_STREAMS, streamSeed } from './random'
import { classifyGround, type Zone } from './zones'

// world units, fixed since what goes on them stays the same size
const PLACEMENT_SPACING = 1
// world units of padding, so rounding can't miss a triangle at its edge
const BUCKET_PADDING = 1e-6

export type Vec3 = { x: number; y: number; z: number }

export type Placement = {
  // on the top surface, in world space
  position: Vec3
  // of the face it's on, unit length and pointing up out of the ground
  normal: Vec3
  zone: Zone
}

// its own stream, so params that leave the outline alone leave placements put
export function placeOnIsland(island: IslandMesh, seed: number): Placement[] {
  const { positions, indices, terrain } = island
  function pointOf(vertex: number) {
    return { x: positions[vertex * 3], y: positions[vertex * 3 + 2] }
  }
  const outline: Point2[] = []
  for (let vertex = 0; vertex < terrain.rimVertexCount; vertex++) {
    outline.push(pointOf(vertex))
  }
  const rivers = island.rivers.map(({ path, reach }) => ({
    middle: path.map(pointOf),
    reach,
  }))
  const rng = createRng(streamSeed(seed, RNG_STREAMS.placement))
  const samples = poissonDisk(outline, rng, PLACEMENT_SPACING)
  let peak = 0
  for (const height of terrain.heights) peak = Math.max(peak, height)
  const surface = createSurfaceLookup(island)

  return samples.map((sample) => {
    const triangle = surface.triangleAt(sample)
    const corners = indices.subarray(triangle * 3, triangle * 3 + 3)
    const weights = barycentric(positions, corners, sample)
    function interpolate(values: Float32Array) {
      return (
        values[corners[0]] * weights[0] +
        values[corners[1]] * weights[1] +
        values[corners[2]] * weights[2]
      )
    }
    // the triangle's flat, so its corners' blended heights land on its surface
    const height = interpolate(terrain.heights)
    const normal = faceNormal(positions, corners)
    // vertex slopes average away a steep face between flatter ones
    const faceSlope = (Math.acos(normal.y) * 180) / Math.PI
    const inRiver = rivers.some(
      ({ middle, reach }) => nearestOnPolyline(sample, middle).distance < reach,
    )
    const zone = inRiver
      ? 'river'
      : classifyGround({
          slope: Math.max(interpolate(terrain.slopes), faceSlope),
          // a flat top has no height range, same as in colors.ts
          heightFraction: peak > 0 ? height / peak : 0,
          edgeDistance: interpolate(terrain.edgeDistances),
        })
    return {
      position: { x: sample.x, y: height, z: sample.y },
      normal,
      zone,
    }
  })
}

// triangles bucketed into a grid, about one per cell, so lookups stay cheap
export function createSurfaceLookup(island: IslandMesh) {
  const { positions, indices, terrain } = island
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (let vertex = 0; vertex < terrain.topVertexCount; vertex++) {
    minX = Math.min(minX, positions[vertex * 3])
    minZ = Math.min(minZ, positions[vertex * 3 + 2])
    maxX = Math.max(maxX, positions[vertex * 3])
    maxZ = Math.max(maxZ, positions[vertex * 3 + 2])
  }
  const cellSize = Math.sqrt(
    ((maxX - minX) * (maxZ - minZ)) / terrain.topTriangleCount,
  )
  const columns = Math.floor((maxX - minX) / cellSize) + 1
  const rows = Math.floor((maxZ - minZ) / cellSize) + 1
  const cells: number[][] = Array.from({ length: columns * rows }, () => [])

  function columnOf(x: number) {
    return Math.floor((x - minX) / cellSize)
  }
  function rowOf(z: number) {
    return Math.floor((z - minZ) / cellSize)
  }

  // in index order, so each cell's list comes out sorted
  for (let triangle = 0; triangle < terrain.topTriangleCount; triangle++) {
    const corners = [...indices.subarray(triangle * 3, triangle * 3 + 3)]
    const xs = corners.map((corner) => positions[corner * 3])
    const zs = corners.map((corner) => positions[corner * 3 + 2])
    const firstColumn = Math.max(columnOf(Math.min(...xs) - BUCKET_PADDING), 0)
    const lastColumn = Math.min(
      columnOf(Math.max(...xs) + BUCKET_PADDING),
      columns - 1,
    )
    const firstRow = Math.max(rowOf(Math.min(...zs) - BUCKET_PADDING), 0)
    const lastRow = Math.min(rowOf(Math.max(...zs) + BUCKET_PADDING), rows - 1)
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        cells[row * columns + column].push(triangle)
      }
    }
  }

  function smallestWeight(triangle: number, point: Point2) {
    const corners = indices.subarray(triangle * 3, triangle * 3 + 3)
    return Math.min(...barycentric(positions, corners, point))
  }

  // the first top triangle in index order with the point, as a full walk finds
  function triangleAt(point: Point2) {
    const column = columnOf(point.x)
    const row = rowOf(point.y)
    if (column >= 0 && column < columns && row >= 0 && row < rows) {
      for (const triangle of cells[row * columns + column]) {
        if (smallestWeight(triangle, point) >= 0) return triangle
      }
    }
    let best = 0
    let bestWeight = -Infinity
    for (let triangle = 0; triangle < terrain.topTriangleCount; triangle++) {
      const smallest = smallestWeight(triangle, point)
      if (smallest <= bestWeight) continue
      best = triangle
      bestWeight = smallest
      if (smallest >= 0) break
    }
    return best
  }

  // in footprint space. past the rim, the rim's face there carries on out
  function heightAt(point: Point2) {
    const triangle = triangleAt(point)
    const corners = indices.subarray(triangle * 3, triangle * 3 + 3)
    const weights = barycentric(positions, corners, point)
    return (
      positions[corners[0] * 3 + 1] * weights[0] +
      positions[corners[1] * 3 + 1] * weights[1] +
      positions[corners[2] * 3 + 1] * weights[2]
    )
  }

  return { triangleAt, heightAt }
}

export type SurfaceLookup = ReturnType<typeof createSurfaceLookup>

// a corner's weight is the share of area across from it, in footprint space
function barycentric(
  positions: Float32Array,
  corners: Uint32Array,
  point: Point2,
): [number, number, number] {
  const [a, b, c] = corners
  const aX = positions[a * 3] - point.x
  const aY = positions[a * 3 + 2] - point.y
  const bX = positions[b * 3] - point.x
  const bY = positions[b * 3 + 2] - point.y
  const cX = positions[c * 3] - point.x
  const cY = positions[c * 3 + 2] - point.y
  const acrossA = bX * cY - bY * cX
  const acrossB = cX * aY - cY * aX
  const acrossC = aX * bY - aY * bX
  const area = acrossA + acrossB + acrossC
  return [acrossA / area, acrossB / area, acrossC / area]
}

// top faces wind counter-clockwise from above, so this points up
function faceNormal(positions: Float32Array, corners: Uint32Array): Vec3 {
  const [a, b, c] = corners
  const abX = positions[b * 3] - positions[a * 3]
  const abY = positions[b * 3 + 1] - positions[a * 3 + 1]
  const abZ = positions[b * 3 + 2] - positions[a * 3 + 2]
  const acX = positions[c * 3] - positions[a * 3]
  const acY = positions[c * 3 + 1] - positions[a * 3 + 1]
  const acZ = positions[c * 3 + 2] - positions[a * 3 + 2]
  const x = abY * acZ - abZ * acY
  const y = abZ * acX - abX * acZ
  const z = abX * acY - abY * acX
  const length = Math.sqrt(x * x + y * y + z * z)
  return { x: x / length, y: y / length, z: z / length }
}
