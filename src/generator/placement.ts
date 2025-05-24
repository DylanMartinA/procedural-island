import type { Point2 } from './footprint'
import type { IslandMesh } from './island'
import { poissonDisk } from './poisson'
import { createRng, RNG_STREAMS, streamSeed } from './random'
import { classifyGround, type Zone } from './zones'

// closest two placements can be, in world units. fixed rather than scaled
// with the island, since whatever goes on them stays the same size
const PLACEMENT_SPACING = 1

export type Vec3 = { x: number; y: number; z: number }

export type Placement = {
  // on the top surface, in world space
  position: Vec3
  // of the face it's on, unit length and pointing up out of the ground
  normal: Vec3
  zone: Zone
}

// spots on the top for things to go, each with the kind of ground it's on.
// kept out of generateIsland, so what sits on an island can change without
// rebuilding it. seed is the island's. its placement stream doesn't care how
// many draws the terrain took, so params that leave the outline alone leave
// the placements where they were
export function placeOnIsland(island: IslandMesh, seed: number): Placement[] {
  const { positions, indices, terrain } = island
  const outline: Point2[] = []
  for (let vertex = 0; vertex < terrain.rimVertexCount; vertex++) {
    outline.push({ x: positions[vertex * 3], y: positions[vertex * 3 + 2] })
  }
  const rng = createRng(streamSeed(seed, RNG_STREAMS.placement))
  const samples = poissonDisk(outline, rng, PLACEMENT_SPACING)
  let peak = 0
  for (const height of terrain.heights) peak = Math.max(peak, height)

  return samples.map((sample) => {
    const triangle = containingTriangle(island, sample)
    const corners = indices.subarray(triangle * 3, triangle * 3 + 3)
    const weights = barycentric(positions, corners, sample)
    function interpolate(values: Float32Array) {
      return (
        values[corners[0]] * weights[0] +
        values[corners[1]] * weights[1] +
        values[corners[2]] * weights[2]
      )
    }
    // the triangle is flat, so its corners' heights blended this way land
    // right on its surface
    const height = interpolate(terrain.heights)
    const normal = faceNormal(positions, corners)
    // the vertex slopes average out the faces round each vertex, and a steep
    // face between flatter ones got lost. over 300 seeds at the defaults about
    // a quarter of the placements sat on a face steeper than their zone
    // allowed, some by nearly 30 degrees
    const faceSlope = (Math.acos(normal.y) * 180) / Math.PI
    const zone = classifyGround({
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

// the top's height straight over or under a point in footprint space. past
// the rim, the face along the rim there carries on out to it
export function surfaceHeight(island: IslandMesh, point: Point2) {
  const { positions, indices } = island
  const triangle = containingTriangle(island, point)
  const corners = indices.subarray(triangle * 3, triangle * 3 + 3)
  const weights = barycentric(positions, corners, point)
  return (
    positions[corners[0] * 3 + 1] * weights[0] +
    positions[corners[1] * 3 + 1] * weights[1] +
    positions[corners[2] * 3 + 1] * weights[2]
  )
}

// the top triangle the point is furthest inside, by its smallest barycentric
// weight. a point right on an edge can come out a hair outside both triangles
// there, and this still settles on one of them
function containingTriangle(island: IslandMesh, point: Point2) {
  const { positions, indices, terrain } = island
  let best = 0
  let bestWeight = -Infinity
  for (let triangle = 0; triangle < terrain.topTriangleCount; triangle++) {
    const corners = indices.subarray(triangle * 3, triangle * 3 + 3)
    const smallest = Math.min(...barycentric(positions, corners, point))
    if (smallest <= bestWeight) continue
    best = triangle
    bestWeight = smallest
    if (smallest >= 0) break
  }
  return best
}

// each corner's weight is the share of the triangle's area across from it, in
// footprint space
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

// the top's faces are wound counter-clockwise seen from above, so this comes
// out pointing up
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
