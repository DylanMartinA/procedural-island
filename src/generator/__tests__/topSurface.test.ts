import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { buildTopSurfaceMesh } from '../mesh'
import { createRng } from '../random'
import { buildRingLayout, topSurfaceHeights } from '../topSurface'

const SEEDS = [1, 2, 3, 42, 1000]

function buildIsland(seed: number, pointCount: number, ringCount: number) {
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, 6, 0.35, pointCount)
  const layout = buildRingLayout(footprint, ringCount)
  const mesh = buildTopSurfaceMesh(layout, topSurfaceHeights(layout, rng))
  return { footprint, layout, mesh }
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
      const vertexCount = 1 + ringCount * pointCount
      // a fan of pointCount triangles, then two per quad between rings
      const triangleCount = pointCount + 2 * pointCount * (ringCount - 1)
      expect(mesh.positions).toHaveLength(vertexCount * 3)
      expect(mesh.normals).toHaveLength(vertexCount * 3)
      expect(mesh.indices).toHaveLength(triangleCount * 3)
      expect(Math.max(...mesh.indices)).toBe(vertexCount - 1)
    }
  })

  it('faces every triangle up', () => {
    for (const seed of SEEDS) {
      const { positions, indices } = buildIsland(seed, 64, 16).mesh
      for (let triangle = 0; triangle < indices.length; triangle += 3) {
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

  it('gives unit vertex normals that point up', () => {
    for (const seed of SEEDS) {
      const { normals } = buildIsland(seed, 64, 16).mesh
      for (let vertex = 0; vertex < normals.length; vertex += 3) {
        const x = normals[vertex]
        const y = normals[vertex + 1]
        const z = normals[vertex + 2]
        expect(Math.sqrt(x * x + y * y + z * z)).toBeCloseTo(1, 6)
        expect(y).toBeGreaterThan(0)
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
