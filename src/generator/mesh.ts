import type { Point2 } from './footprint'
import type { Triangle } from './triangulate'
import type { Underside } from './underside'

export type MeshArrays = {
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
}

export type TopSurface = {
  // starting with the footprint outline, point for point
  points: Point2[]
  heights: number[]
  // counter-clockwise in footprint space
  triangles: Triangle[]
}

// the top points first, starting with the outline, then the underside rings
// from the top down, then the tips and the hub if there is one. point 0 first
// in each ring
export function buildIslandMesh(top: TopSurface, underside: Underside) {
  const undersideRingCount = underside.rings.length
  const pointCount = underside.rings[0].length
  const undersideStart = top.points.length

  function undersideVertex(ring: number, point: number) {
    return undersideStart + ring * pointCount + point
  }

  // going down the sides, level 0 is the rim and the underside rings follow.
  // the rim is the top's own outline vertices, so the two halves share them
  function sideVertex(level: number, point: number) {
    if (level === 0) return point
    return undersideVertex(level - 1, point)
  }

  const { tips, hubDepth } = underside
  const tipStart = undersideStart + undersideRingCount * pointCount
  const hubVertex = tipStart + tips.length
  const vertexCount = hubVertex + (hubDepth === undefined ? 0 : 1)
  const positions = new Float32Array(vertexCount * 3)
  top.points.forEach((point, index) => {
    writeVertex(positions, index, point, top.heights[index])
  })
  underside.rings.forEach((ring, ringIndex) => {
    ring.forEach((point, pointIndex) => {
      const depth = underside.depths[ringIndex]
      const vertex = undersideVertex(ringIndex, pointIndex)
      writeVertex(positions, vertex, point, -depth)
    })
  })
  tips.forEach((tip, index) => {
    writeVertex(positions, tipStart + index, tip.point, -tip.depth)
  })
  if (hubDepth !== undefined) {
    writeVertex(positions, hubVertex, { x: 0, y: 0 }, -hubDepth)
  }

  // quads from the rim down through the underside rings, a fan from each tip
  // over its sector of the last ring, which covers every last ring edge once,
  // and two triangles per tip around the hub
  const hubTriangleCount = hubDepth === undefined ? 0 : tips.length * 2
  const undersideTriangleCount =
    pointCount * (2 * undersideRingCount + 1) + hubTriangleCount
  const indices = new Uint32Array(
    (top.triangles.length + undersideTriangleCount) * 3,
  )
  let cursor = 0
  function addTriangle(a: number, b: number, c: number) {
    indices[cursor++] = a
    indices[cursor++] = b
    indices[cursor++] = c
  }

  // footprint y becoming world z mirrors the plane, so triangles that are
  // counter-clockwise in footprint space come out clockwise seen from +y.
  // three.js wants counter-clockwise for the front, so each one is flipped
  for (const [a, b, c] of top.triangles) addTriangle(a, c, b)

  // the sides shrink going down, so the lower ring of each pair is the inner
  // one. wound so they face out and down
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

  // counter-clockwise in footprint space faces down from here on. a lone tip's
  // sector wraps all the way round to where it started
  const lastRing = undersideRingCount - 1
  tips.forEach((tip, index) => {
    const nextTip = tips[(index + 1) % tips.length]
    const sectorSize =
      ((nextTip.firstPoint - tip.firstPoint + pointCount - 1) % pointCount) + 1
    for (let step = 0; step < sectorSize; step++) {
      const point = (tip.firstPoint + step) % pointCount
      addTriangle(
        tipStart + index,
        undersideVertex(lastRing, point),
        undersideVertex(lastRing, (point + 1) % pointCount),
      )
    }
  })

  // the fans leave a gap between each pair of neighboring tips, down from the
  // point their sectors share. the hub closes them all
  if (hubDepth !== undefined) {
    tips.forEach((tip, index) => {
      const nextTip = tips[(index + 1) % tips.length]
      const tipVertex = tipStart + index
      addTriangle(
        hubVertex,
        undersideVertex(lastRing, tip.firstPoint),
        tipVertex,
      )
      addTriangle(
        hubVertex,
        tipVertex,
        undersideVertex(lastRing, nextTip.firstPoint),
      )
    })
  }

  return { positions, indices }
}

// summing the raw cross products weights each face by its area, since a cross
// product's length is twice the triangle's area. sums stay in doubles until
// the final normalize
export function computeVertexNormals(
  positions: Float32Array,
  indices: Uint32Array,
) {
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
