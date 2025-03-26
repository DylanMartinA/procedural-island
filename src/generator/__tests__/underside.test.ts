import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { buildIslandMesh } from '../mesh'
import { DEFAULT_PARAMS } from '../params'
import { createRng } from '../random'
import { buildRingLayout, topSurfaceHeights } from '../topSurface'
import { buildUnderside } from '../underside'

const SEEDS = [1, 2, 3, 42, 1000]
const POINT_COUNT = DEFAULT_PARAMS.footprintPoints
const RING_COUNT = DEFAULT_PARAMS.topRingCount
const RIM_START = 1 + (RING_COUNT - 1) * POINT_COUNT
const TOP_TRIANGLE_COUNT = POINT_COUNT * (2 * RING_COUNT - 1)

function buildIsland(seed: number) {
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, DEFAULT_PARAMS)
  const layout = buildRingLayout(footprint, RING_COUNT)
  const heights = topSurfaceHeights(layout, rng, DEFAULT_PARAMS)
  const underside = buildUnderside(footprint, rng, DEFAULT_PARAMS)
  const mesh = buildIslandMesh(layout, heights, underside)
  return { footprint, underside, mesh }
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
      const { positions, indices } = buildIsland(seed).mesh
      const usedByUnderside = new Set(indices.slice(TOP_TRIANGLE_COUNT * 3))
      const rimPositions = new Set<string>()
      for (let point = 0; point < POINT_COUNT; point++) {
        const vertex = RIM_START + point
        expect(usedByUnderside.has(vertex)).toBe(true)
        rimPositions.add(positions.slice(vertex * 3, vertex * 3 + 3).join())
      }
      const vertexCount = positions.length / 3
      for (let vertex = 0; vertex < vertexCount; vertex++) {
        if (vertex >= RIM_START && vertex < RIM_START + POINT_COUNT) continue
        const position = positions.slice(vertex * 3, vertex * 3 + 3).join()
        expect(rimPositions.has(position)).toBe(false)
      }
    }
  })

  it('faces every underside triangle away from the axis or down', () => {
    for (const seed of SEEDS) {
      const { positions, indices } = buildIsland(seed).mesh
      const undersideIndices = indices.slice(TOP_TRIANGLE_COUNT * 3)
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
