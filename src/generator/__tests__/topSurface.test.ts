import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { buildIslandMesh } from '../mesh'
import { computeVertexNormals } from '../normals'
import { clampParams, DEFAULT_PARAMS } from '../params'
import { createRng } from '../random'
import { topPoints, topTriangles } from '../topPoints'
import { createHeightField, pointHeights } from '../topSurface'
import { buildUnderside } from '../underside'

const SEEDS = [1, 2, 3, 42, 1000]
const UNDERSIDE_RING_COUNT = DEFAULT_PARAMS.undersideRingCount

// the same steps in the same order as generateIsland
function buildIsland(seed: number, params = DEFAULT_PARAMS) {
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
  it('matches vertex and index counts to the top points and triangles', () => {
    for (const pointCount of [3, 16, 64]) {
      const params = { ...DEFAULT_PARAMS, footprintPoints: pointCount }
      const { top, mesh } = buildIsland(1, params)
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

describe('terraces', () => {
  it('rounds every height to a level, with the rim on the bottom one', () => {
    for (const terraceSteps of [1, 3, 8]) {
      const params = { ...DEFAULT_PARAMS, terraceSteps }
      const step = params.plateauHeight / terraceSteps
      for (const seed of SEEDS) {
        const { footprint, top } = buildIsland(seed, params)
        const levels = top.heights.map((height) => height / step)
        for (const level of levels) {
          expect(level).toBeCloseTo(Math.round(level), 9)
          expect(level).toBeGreaterThanOrEqual(0)
        }
        expect(levels.slice(0, footprint.length)).toEqual(
          footprint.map(() => 0),
        )
      }
    }
  })

  it('stays within half a level of the smooth heights', () => {
    const smooth = buildIsland(42).top.heights
    const params = { ...DEFAULT_PARAMS, terraceSteps: 4 }
    const halfStep = params.plateauHeight / 4 / 2
    buildIsland(42, params).top.heights.forEach((height, index) => {
      expect(Math.abs(height - smooth[index])).toBeLessThanOrEqual(halfStep)
    })
  })

  it('only moves the top surface up or down', () => {
    // no rng draws and no change to which points get joined up, so the
    // footprint, the underside and the triangles all stay put
    for (const seed of SEEDS) {
      const smooth = buildIsland(seed)
      const terraced = buildIsland(seed, { ...DEFAULT_PARAMS, terraceSteps: 3 })
      expect(terraced.mesh.indices).toEqual(smooth.mesh.indices)
      const topEnd = smooth.top.points.length
      const { positions } = terraced.mesh
      smooth.mesh.positions.forEach((value, index) => {
        const vertex = Math.floor(index / 3)
        const isHeight = index % 3 === 1
        if (isHeight && vertex < topEnd) return
        expect(positions[index]).toBe(value)
      })
    }
  })

  it('leaves a flat top flat instead of dividing by zero', () => {
    // clamped, so the noise gets capped at the plateau height like it would
    // in generateIsland
    const params = clampParams({
      ...DEFAULT_PARAMS,
      plateauHeight: 0,
      terraceSteps: 4,
    })
    for (const height of buildIsland(1, params).top.heights) {
      expect(height).toBeCloseTo(0, 12)
    }
  })
})
