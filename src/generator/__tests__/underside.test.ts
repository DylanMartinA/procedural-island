import { describe, expect, it } from 'vitest'
import { generateFootprint } from '../footprint'
import { generateIsland } from '../island'
import { buildIslandMesh } from '../mesh'
import { DEFAULT_PARAMS, PARAM_RANGES } from '../params'
import { createRng } from '../random'
import { topPoints, topTriangles } from '../topPoints'
import { createHeightField, pointHeights } from '../topSurface'
import { buildUnderside } from '../underside'
import { validateMesh } from '../validate'

const SEEDS = [1, 2, 3, 42, 1000]
const POINT_COUNT = DEFAULT_PARAMS.footprintPoints
// wide enough for several tips
const LARGE_PARAMS = { ...DEFAULT_PARAMS, footprintRadius: 12 }
// notched enough that some sectors have little room for a tip, though most
// islands still keep several
const JAGGED_PARAMS = {
  ...DEFAULT_PARAMS,
  footprintRadius: 14,
  footprintIrregularity: 0.5,
  footprintWarp: 0.8,
  footprintNoiseFrequency: 0.9,
}

// the same steps in the same order as generateIsland
function buildIsland(seed: number, params = DEFAULT_PARAMS) {
  const rng = createRng(seed)
  const footprint = generateFootprint(rng, params)
  const heightAt = createHeightField(rng, params)
  const underside = buildUnderside(footprint, rng, params)
  const points = topPoints(footprint, rng, params)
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
  it('closes small islands with one tip straight below the center', () => {
    for (const seed of SEEDS) {
      const { mesh, underside } = buildIsland(seed)
      expect(underside.tips).toEqual([
        { point: { x: 0, y: 0 }, depth: expect.any(Number), firstPoint: 0 },
      ])
      expect(underside.hubDepth).toBeUndefined()
      const { positions } = mesh
      const tip = positions.length / 3 - 1
      for (let vertex = 0; vertex < tip; vertex++) {
        expect(positions[tip * 3 + 1]).toBeLessThan(positions[vertex * 3 + 1])
      }
    }
  })

  it('closes large islands with several tips around a hub above them', () => {
    for (const seed of SEEDS) {
      const { underside } = buildIsland(seed, LARGE_PARAMS)
      const { tips, depths, hubDepth } = underside
      expect(tips.length).toBeGreaterThan(1)
      expect(hubDepth).toBeGreaterThan(depths[depths.length - 1])
      for (const tip of tips) expect(tip.depth).toBeGreaterThan(hubDepth!)
      // in order around the last ring once, a sector of at least two edges
      // each
      const sectorSizes = tips.map((tip, index) => {
        const next = tips[(index + 1) % tips.length]
        return (next.firstPoint - tip.firstPoint + POINT_COUNT) % POINT_COUNT
      })
      for (const size of sectorSizes) expect(size).toBeGreaterThanOrEqual(2)
      expect(sectorSizes.reduce((total, size) => total + size)).toBe(
        POINT_COUNT,
      )
    }
  })

  it('adds tips as the island gets bigger', () => {
    // the footprint scales straight up with the radius for a given seed, so
    // the count can only go up along these
    const radii = [2, 6, 8, 12, 16]
    for (const seed of SEEDS) {
      const counts = radii.map((footprintRadius) => {
        const params = { ...DEFAULT_PARAMS, footprintRadius }
        return buildIsland(seed, params).underside.tips.length
      })
      expect(counts[0]).toBe(1)
      for (let index = 1; index < counts.length; index++) {
        expect(counts[index]).toBeGreaterThanOrEqual(counts[index - 1])
      }
      expect(counts[counts.length - 1]).toBeGreaterThanOrEqual(4)
    }
  })

  it('gives every tip room from the hub and from its neighbors', () => {
    let severalTips = 0
    for (let seed = 0; seed < 50; seed++) {
      const { underside } = buildIsland(seed, JAGGED_PARAMS)
      const { tips, rings } = underside
      if (tips.length === 1) continue
      severalTips++
      const lastRing = rings[rings.length - 1]
      const ringRadius =
        lastRing.reduce((total, point) => total + distanceFromAxis(point), 0) /
        lastRing.length
      tips.forEach((tip, index) => {
        const next = tips[(index + 1) % tips.length].point
        const gap = { x: next.x - tip.point.x, y: next.y - tip.point.y }
        // the hub is straight below the center
        expect(distanceFromAxis(tip.point)).toBeGreaterThan(0.15 * ringRadius)
        expect(distanceFromAxis(gap)).toBeGreaterThan(0.15 * ringRadius)
      })
    }
    expect(severalTips).toBeGreaterThan(25)
  })

  it('faces every triangle under the last ring straight down', () => {
    // then the tips and the hub make one sheet hanging off the last ring, which
    // can't pass through itself. validation can't see that
    const islands = SEEDS.flatMap((seed) => [
      buildIsland(seed),
      buildIsland(seed, LARGE_PARAMS),
      buildIsland(seed, JAGGED_PARAMS),
    ])
    for (const { mesh, underside } of islands) {
      const { positions, indices } = mesh
      const lastHeight = Math.fround(
        -underside.depths[underside.depths.length - 1],
      )
      for (let start = 0; start < indices.length; start += 3) {
        const [a, b, c] = [0, 1, 2].map((corner) => {
          const vertex = indices[start + corner] * 3
          return positions.slice(vertex, vertex + 3)
        })
        if (![a, b, c].every((corner) => corner[1] <= lastHeight)) continue
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        expect(ab[2] * ac[0] - ab[0] * ac[2]).toBeLessThan(0)
      }
    }
  })

  it('keeps large islands closed and facing out', () => {
    for (let seed = 0; seed < 20; seed++) {
      const island = generateIsland(seed, LARGE_PARAMS)
      expect(validateMesh(island), `seed ${seed}`).toEqual([])
    }
  })

  it('steps the rings down, with short ledges every two rings', () => {
    const params = { ...DEFAULT_PARAMS, undersideRingCount: 8 }
    for (const seed of SEEDS) {
      const { underside } = buildIsland(seed, params)
      const levels = [0, ...underside.depths]
      const gaps = levels.slice(1).map((depth, index) => depth - levels[index])
      // between rings 2 and 3, 4 and 5, 6 and 7. the rim's gap is the first
      const ledges = [2, 4, 6]
      const walls = gaps.filter((_, index) => !ledges.includes(index))
      for (const ledge of ledges) {
        expect(gaps[ledge]).toBeGreaterThan(0)
        expect(gaps[ledge]).toBeLessThan(Math.min(...walls) / 2)
      }
    }
  })

  it('lets neighboring rings swap radius only a little', () => {
    const noisiest = {
      ...DEFAULT_PARAMS,
      undersideNoiseShare: PARAM_RANGES.undersideNoiseShare.max,
      undersideNoiseFrequency: PARAM_RANGES.undersideNoiseFrequency.max,
    }
    for (const params of [DEFAULT_PARAMS, noisiest]) {
      for (const seed of SEEDS) {
        const { footprint, underside } = buildIsland(seed, params)
        const sides = [footprint, ...underside.rings]
        for (let ring = 1; ring < sides.length; ring++) {
          sides[ring].forEach((point, index) => {
            const above = sides[ring - 1][index]
            const pokeOut = distanceFromAxis(point) - distanceFromAxis(above)
            const radius = distanceFromAxis(footprint[index])
            expect(pokeOut).toBeLessThan(0.1 * radius)
          })
        }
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
    const islands = SEEDS.flatMap((seed) => [
      buildIsland(seed),
      buildIsland(seed, LARGE_PARAMS),
    ])
    for (const { mesh, topIndexCount } of islands) {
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
