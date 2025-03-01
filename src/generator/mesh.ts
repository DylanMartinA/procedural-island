import type { Point2 } from './footprint'
import type { RingHeights, RingLayout } from './topSurface'
import type { Underside } from './underside'

export type MeshArrays = {
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
}

// vertex 0 is the top center, then the top rings from the inside out, the
// underside rings from the top down, and the tip. point 0 first in each ring
export function buildIslandMesh(
  layout: RingLayout,
  heights: RingHeights,
  underside: Underside,
): MeshArrays {
  const ringCount = layout.rings.length
  const undersideRingCount = underside.rings.length
  const pointCount = layout.rings[0].length
  const undersideStart = 1 + ringCount * pointCount

  function ringVertex(ring: number, point: number) {
    return 1 + ring * pointCount + point
  }

  function undersideVertex(ring: number, point: number) {
    return undersideStart + ring * pointCount + point
  }

  // going down the sides, level 0 is the rim and the underside rings follow.
  // the rim is the top's own vertices, so the two halves share them
  function sideVertex(level: number, point: number) {
    if (level === 0) return ringVertex(ringCount - 1, point)
    return undersideVertex(level - 1, point)
  }

  const tipVertex = undersideStart + undersideRingCount * pointCount
  const vertexCount = tipVertex + 1
  const positions = new Float32Array(vertexCount * 3)
  writeVertex(positions, 0, layout.center, heights.center)
  layout.rings.forEach((ring, ringIndex) => {
    ring.forEach((point, pointIndex) => {
      const height = heights.rings[ringIndex][pointIndex]
      writeVertex(positions, ringVertex(ringIndex, pointIndex), point, height)
    })
  })
  underside.rings.forEach((ring, ringIndex) => {
    ring.forEach((point, pointIndex) => {
      const depth = underside.depths[ringIndex]
      const vertex = undersideVertex(ringIndex, pointIndex)
      writeVertex(positions, vertex, point, -depth)
    })
  })
  writeVertex(positions, tipVertex, underside.tip, -underside.tipDepth)

  // a center fan plus two triangles per quad between neighboring rings.
  // footprint y becoming world z mirrors the plane, so triangles that are
  // clockwise in footprint space come out counter-clockwise seen from +y,
  // which three.js treats as the front. the top triangles are listed that way
  const topTriangleCount = pointCount * (2 * ringCount - 1)
  // quads from the rim down through the underside rings, then a fan to the tip
  const undersideTriangleCount = pointCount * (2 * undersideRingCount + 1)
  const indices = new Uint32Array(
    (topTriangleCount + undersideTriangleCount) * 3,
  )
  let cursor = 0
  function addTriangle(a: number, b: number, c: number) {
    indices[cursor++] = a
    indices[cursor++] = b
    indices[cursor++] = c
  }

  for (let point = 0; point < pointCount; point++) {
    const next = (point + 1) % pointCount
    addTriangle(0, ringVertex(0, next), ringVertex(0, point))
  }

  for (let ring = 0; ring < ringCount - 1; ring++) {
    for (let point = 0; point < pointCount; point++) {
      const next = (point + 1) % pointCount
      const inner = ringVertex(ring, point)
      const innerNext = ringVertex(ring, next)
      const outer = ringVertex(ring + 1, point)
      const outerNext = ringVertex(ring + 1, next)
      addTriangle(inner, innerNext, outerNext)
      addTriangle(inner, outerNext, outer)
    }
  }

  // the sides shrink going down, so the lower ring of each pair is the inner
  // one. same quads as the top, wound the other way so they face down
  for (let level = 0; level < undersideRingCount; level++) {
    for (let point = 0; point < pointCount; point++) {
      const next = (point + 1) % pointCount
      const upper = sideVertex(level, point)
      const upperNext = sideVertex(level, next)
      const lower = sideVertex(level + 1, point)
      const lowerNext = sideVertex(level + 1, next)
      addTriangle(lower, upperNext, lowerNext)
      addTriangle(lower, upper, upperNext)
    }
  }

  // the top's center fan flipped over
  const lastRing = undersideRingCount - 1
  for (let point = 0; point < pointCount; point++) {
    const next = (point + 1) % pointCount
    addTriangle(
      tipVertex,
      undersideVertex(lastRing, point),
      undersideVertex(lastRing, next),
    )
  }

  const normals = computeVertexNormals(positions, indices)
  return { positions, normals, indices }
}

// summing the raw cross products weights each face by its area, since a cross
// product's length is twice the triangle's area. sums stay in doubles until
// the final normalize
function computeVertexNormals(positions: Float32Array, indices: Uint32Array) {
  const sums = new Float64Array(positions.length)
  for (let triangle = 0; triangle < indices.length; triangle += 3) {
    const a = indices[triangle] * 3
    const b = indices[triangle + 1] * 3
    const c = indices[triangle + 2] * 3
    const abX = positions[b] - positions[a]
    const abY = positions[b + 1] - positions[a + 1]
    const abZ = positions[b + 2] - positions[a + 2]
    const acX = positions[c] - positions[a]
    const acY = positions[c + 1] - positions[a + 1]
    const acZ = positions[c + 2] - positions[a + 2]
    const normalX = abY * acZ - abZ * acY
    const normalY = abZ * acX - abX * acZ
    const normalZ = abX * acY - abY * acX
    for (const vertex of [a, b, c]) {
      sums[vertex] += normalX
      sums[vertex + 1] += normalY
      sums[vertex + 2] += normalZ
    }
  }

  // sqrt rather than Math.hypot: sqrt is exactly rounded everywhere, hypot
  // isn't, and a port should land on the same bits
  const normals = new Float32Array(positions.length)
  for (let vertex = 0; vertex < sums.length; vertex += 3) {
    const x = sums[vertex]
    const y = sums[vertex + 1]
    const z = sums[vertex + 2]
    const length = Math.sqrt(x * x + y * y + z * z)
    normals[vertex] = x / length
    normals[vertex + 1] = y / length
    normals[vertex + 2] = z / length
  }
  return normals
}

// the one place footprint space turns into world space
function writeVertex(
  positions: Float32Array,
  vertex: number,
  point: Point2,
  height: number,
) {
  positions[vertex * 3] = point.x
  positions[vertex * 3 + 1] = height
  positions[vertex * 3 + 2] = point.y
}
