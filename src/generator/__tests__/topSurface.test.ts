import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { buildIslandMesh, computeVertexNormals } from '../mesh'
import { DEFAULT_PARAMS } from '../params'
import { createRng } from '../random'
import { topPoints, topTriangles } from '../topPoints'
import { buildRingLayout, createHeightField, pointHeights } from '../topSurface'
import { buildUnderside } from '../underside'

const SEEDS = [1, 2, 3, 42, 1000]
const UNDERSIDE_RING_COUNT = DEFAULT_PARAMS.undersideRingCount

// the same steps in the same order as generateIsland
function buildIsland(
  seed: number,
  pointCount = DEFAULT_PARAMS.footprintPoints,
) {
  const params = { ...DEFAULT_PARAMS, footprintPoints: pointCount }
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, params)
  const heightAt = createHeightField(rng, params)
  const underside = buildUnderside(footprint, rng, params)
  const points = topPoints(footprint, rng, params)
  const triangles = topTriangles(points, footprint)
  const heights = pointHeights(points, footprint, heightAt)
  const top = { points, heights, triangles }
  const { positions, indices } = buildIslandMesh(top, underside)
  const normals = computeVertexNormals(positions, indices)
  return { footprint, top, mesh: { positions, normals, indices } }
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
    const footprint = generateFootprint(createRng(1), {
      ...DEFAULT_PARAMS,
      footprintPoints: 48,
    })
    const layout = buildRingLayout(footprint, 10)
    expect(layout.rings).toHaveLength(10)
    for (const ring of layout.rings) expect(ring).toHaveLength(48)
  })

  it('matches vertex and index counts to the top points and triangles', () => {
    for (const pointCount of [3, 16, 64]) {
      const { top, mesh } = buildIsland(1, pointCount)
      // underside rings plus the tip. quads from the rim down, then a fan
      const vertexCount =
        top.points.length + UNDERSIDE_RING_COUNT * pointCount + 1
      const triangleCount =
        top.triangles.length + pointCount * (2 * UNDERSIDE_RING_COUNT + 1)
      expect(mesh.positions).toHaveLength(vertexCount * 3)
      expect(mesh.normals).toHaveLength(vertexCount * 3)
      expect(mesh.indices).toHaveLength(triangleCount * 3)
      expect(Math.max(...mesh.indices)).toBe(vertexCount - 1)
    }
  })

  it('faces every top triangle up', () => {
    for (const seed of SEEDS) {
      const { top, mesh } = buildIsland(seed)
      const { positions, indices } = mesh
      for (
        let triangle = 0;
        triangle < top.triangles.length * 3;
        triangle += 3
      ) {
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
      const { top, mesh } = buildIsland(seed)
      const { normals } = mesh
      const topEnd = top.points.length * 3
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
      const { footprint, mesh } = buildIsland(seed)
      footprint.forEach((point, index) => {
        expect(mesh.positions[index * 3]).toBeCloseTo(point.x, 5)
        expect(mesh.positions[index * 3 + 1]).toBe(0)
        expect(mesh.positions[index * 3 + 2]).toBeCloseTo(point.y, 5)
      })
    }
  })

  it('keeps the inside above the rim and under the plateau plus its noise', () => {
    const { plateauHeight, heightNoiseAmplitude } = DEFAULT_PARAMS
    for (const seed of SEEDS) {
      const { footprint, top } = buildIsland(seed)
      for (const height of top.heights.slice(footprint.length)) {
        expect(height).toBeGreaterThan(0)
        expect(height).toBeLessThanOrEqual(plateauHeight + heightNoiseAmplitude)
      }
    }
  })

  it('gives the same mesh for the same seed', () => {
    const first = buildIsland(42).mesh
    const second = buildIsland(42).mesh
    expect(second.positions).toEqual(first.positions)
    expect(second.normals).toEqual(first.normals)
    expect(second.indices).toEqual(first.indices)
  })
})
