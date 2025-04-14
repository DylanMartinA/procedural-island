import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { buildIslandMesh } from '../mesh'
import { DEFAULT_PARAMS } from '../params'
import { createRng } from '../random'
import { topPoints, topTriangles } from '../topPoints'
import { createHeightField, pointHeights } from '../topSurface'
import { buildUnderside } from '../underside'

const SEEDS = [1, 2, 3, 42, 1000]
const POINT_COUNT = DEFAULT_PARAMS.footprintPoints

// the same steps in the same order as generateIsland
function buildIsland(seed: number) {
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, DEFAULT_PARAMS)
  const heightAt = createHeightField(rng, DEFAULT_PARAMS)
  const underside = buildUnderside(footprint, rng, DEFAULT_PARAMS)
  const points = topPoints(footprint, rng, DEFAULT_PARAMS)
  const triangles = topTriangles(points, footprint)
  const heights = pointHeights(points, footprint, heightAt)
  const mesh = buildIslandMesh({ points, heights, triangles }, underside)
  // the top's triangles come first in the index list
  const topIndexCount = triangles.length * 3
  return { footprint, underside, mesh, topIndexCount }
}

function distanceFromAxis(point: { x: number; y: number }) {
  return Math.sqrt(point.x * point.x + point.y * point.y)
}

describe('underside', () => {
  it('puts the tip below every other vertex', () => {
    for (const seed of SEEDS) {
      const { positions } = buildIsland(seed).mesh
      const tip = positions.length / 3 - 1
      for (let vertex = 0; vertex < tip; vertex++) {
        expect(positions[tip * 3 + 1]).toBeLessThan(positions[vertex * 3 + 1])
      }
    }
  })

  it('shrinks the rings as they go deeper', () => {
    for (const seed of SEEDS) {
      const { footprint, underside } = buildIsland(seed)
      const sides = [footprint, ...underside.rings]
      for (let ring = 1; ring < sides.length; ring++) {
        sides[ring].forEach((point, index) => {
          const above = sides[ring - 1][index]
          expect(distanceFromAxis(point)).toBeLessThan(distanceFromAxis(above))
        })
      }
      const depths = [0, ...underside.depths, underside.tipDepth]
      for (let level = 1; level < depths.length; level++) {
        expect(depths[level]).toBeGreaterThan(depths[level - 1])
      }
    }
  })

  it('hangs the underside off the rim vertices instead of copies', () => {
    for (const seed of SEEDS) {
      const { mesh, topIndexCount } = buildIsland(seed)
      const { positions, indices } = mesh
      const usedByUnderside = new Set(indices.slice(topIndexCount))
      const rimPositions = new Set<string>()
      // the rim is the outline, the first of the top's points
      for (let vertex = 0; vertex < POINT_COUNT; vertex++) {
        expect(usedByUnderside.has(vertex)).toBe(true)
        rimPositions.add(positions.slice(vertex * 3, vertex * 3 + 3).join())
      }
      const vertexCount = positions.length / 3
      for (let vertex = POINT_COUNT; vertex < vertexCount; vertex++) {
        const position = positions.slice(vertex * 3, vertex * 3 + 3).join()
        expect(rimPositions.has(position)).toBe(false)
      }
    }
  })

  it('faces every underside triangle away from the axis or down', () => {
    for (const seed of SEEDS) {
      const { mesh, topIndexCount } = buildIsland(seed)
      const { positions, indices } = mesh
      const undersideIndices = indices.slice(topIndexCount)
      for (let start = 0; start < undersideIndices.length; start += 3) {
        const [a, b, c] = [0, 1, 2].map((corner) => {
          const vertex = undersideIndices[start + corner] * 3
          return positions.slice(vertex, vertex + 3)
        })
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        const normalX = ab[1] * ac[2] - ab[2] * ac[1]
        const normalY = ab[2] * ac[0] - ab[0] * ac[2]
        const normalZ = ab[0] * ac[1] - ab[1] * ac[0]
        // horizontal offset of the triangle's center from the vertical axis
        const outwardX = a[0] + b[0] + c[0]
        const outwardZ = a[2] + b[2] + c[2]
        const facesOut = normalX * outwardX + normalZ * outwardZ > 0
        expect(facesOut || normalY < 0).toBe(true)
      }
    }
  })
})
