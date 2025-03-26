import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { buildIslandMesh, computeVertexNormals } from '../mesh'
import { DEFAULT_PARAMS } from '../params'
import { createRng } from '../random'
import { buildRingLayout, topSurfaceHeights } from '../topSurface'
import { buildUnderside } from '../underside'

const SEEDS = [1, 2, 3, 42, 1000]
const UNDERSIDE_RING_COUNT = DEFAULT_PARAMS.undersideRingCount

function buildIsland(seed: number, pointCount: number, ringCount: number) {
  const params = {
    ...DEFAULT_PARAMS,
    footprintPoints: pointCount,
    topRingCount: ringCount,
  }
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, params)
  const layout = buildRingLayout(footprint, ringCount)
  const heights = topSurfaceHeights(layout, rng, params)
  const underside = buildUnderside(footprint, rng, params)
  const { positions, indices } = buildIslandMesh(layout, heights, underside)
  const normals = computeVertexNormals(positions, indices)
  return { footprint, layout, mesh: { positions, normals, indices } }
}

// the top surface's vertices and triangles come first in the mesh
function topVertexCount(pointCount: number, ringCount: number) {
  return 1 + ringCount * pointCount
}

function topTriangleCount(pointCount: number, ringCount: number) {
  // a fan of pointCount triangles, then two per quad between rings
  return pointCount + 2 * pointCount * (ringCount - 1)
}

function faceNormalY(positions: Float32Array, a: number, b: number, c: number) {
  const abX = positions[b * 3] - positions[a * 3]
  const abZ = positions[b * 3 + 2] - positions[a * 3 + 2]
  const acX = positions[c * 3] - positions[a * 3]
  const acZ = positions[c * 3 + 2] - positions[a * 3 + 2]
  return abZ * acX - abX * acZ
}

describe('top surface', () => {
  it('has one ring per ring count, each with the footprint point count', () => {
    const { layout } = buildIsland(1, 48, 10)
    expect(layout.rings).toHaveLength(10)
    for (const ring of layout.rings) expect(ring).toHaveLength(48)
  })

  it('matches vertex and index counts to the ring and point counts', () => {
    for (const [pointCount, ringCount] of [
      [3, 1],
      [16, 4],
      [64, 16],
    ]) {
      const { mesh } = buildIsland(1, pointCount, ringCount)
      // underside rings plus the tip. quads from the rim down, then a fan
      const vertexCount =
        topVertexCount(pointCount, ringCount) +
        UNDERSIDE_RING_COUNT * pointCount +
        1
      const triangleCount =
        topTriangleCount(pointCount, ringCount) +
        pointCount * (2 * UNDERSIDE_RING_COUNT + 1)
      expect(mesh.positions).toHaveLength(vertexCount * 3)
      expect(mesh.normals).toHaveLength(vertexCount * 3)
      expect(mesh.indices).toHaveLength(triangleCount * 3)
      expect(Math.max(...mesh.indices)).toBe(vertexCount - 1)
    }
  })

  it('faces every top triangle up', () => {
    for (const seed of SEEDS) {
      const { positions, indices } = buildIsland(seed, 64, 16).mesh
      const topIndexCount = topTriangleCount(64, 16) * 3
      for (let triangle = 0; triangle < topIndexCount; triangle += 3) {
        const normalY = faceNormalY(
          positions,
          indices[triangle],
          indices[triangle + 1],
          indices[triangle + 2],
        )
        expect(normalY).toBeGreaterThan(0)
      }
    }
  })

  it('gives unit vertex normals, pointing up on the top surface', () => {
    for (const seed of SEEDS) {
      const { normals } = buildIsland(seed, 64, 16).mesh
      const topEnd = topVertexCount(64, 16) * 3
      for (let vertex = 0; vertex < normals.length; vertex += 3) {
        const x = normals[vertex]
        const y = normals[vertex + 1]
        const z = normals[vertex + 2]
        expect(Math.sqrt(x * x + y * y + z * z)).toBeCloseTo(1, 6)
        if (vertex < topEnd) expect(y).toBeGreaterThan(0)
      }
    }
  })

  it('puts the rim on the footprint at y = 0', () => {
    for (const seed of SEEDS) {
      const { footprint, mesh } = buildIsland(seed, 64, 16)
      const rimStart = 1 + 15 * 64
      footprint.forEach((point, index) => {
        const vertex = (rimStart + index) * 3
        expect(mesh.positions[vertex]).toBeCloseTo(point.x, 5)
        expect(mesh.positions[vertex + 1]).toBe(0)
        expect(mesh.positions[vertex + 2]).toBeCloseTo(point.y, 5)
      })
    }
  })

  it('gives the same mesh for the same seed', () => {
    const first = buildIsland(42, 64, 16).mesh
    const second = buildIsland(42, 64, 16).mesh
    expect(second.positions).toEqual(first.positions)
    expect(second.normals).toEqual(first.normals)
    expect(second.indices).toEqual(first.indices)
  })
})
