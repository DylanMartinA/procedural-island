import { describe, expect, it } from 'vitest'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS } from '../params'

const SEEDS = [1, 2, 3, 42, 1000]

// a plain circle with a smooth plateau, so the slope and edge distance at any
// point can be worked out by hand
const ROUND = {
  ...DEFAULT_PARAMS,
  footprintIrregularity: 0,
  footprintElongation: 1,
  footprintLobeChance: 0,
  heightNoiseAmplitude: 0,
  riverCount: 0,
}

function topDistances(positions: Float32Array, topVertexCount: number) {
  const distances: number[] = []
  for (let vertex = 0; vertex < topVertexCount; vertex++) {
    distances.push(Math.hypot(positions[vertex * 3], positions[vertex * 3 + 2]))
  }
  return distances
}

// the falloff's own slope in degrees at a distance from the center, from the
// derivative of the smoothstep in topSurface.ts
function falloffSlope(distance: number, params: typeof ROUND) {
  const { footprintRadius, edgeBand, plateauHeight } = params
  const inset = (1 - distance / footprintRadius) / edgeBand
  const drop =
    (plateauHeight * 6 * inset * (1 - inset)) / (edgeBand * footprintRadius)
  return (Math.atan(drop) * 180) / Math.PI
}

describe('terrain metadata', () => {
  it('has one value per top vertex', () => {
    for (const seed of SEEDS) {
      const { positions, indices, terrain } = generateIsland(seed)
      const { topVertexCount, topTriangleCount } = terrain
      expect(terrain.heights).toHaveLength(topVertexCount)
      expect(terrain.slopes).toHaveLength(topVertexCount)
      expect(terrain.edgeDistances).toHaveLength(topVertexCount)
      expect(topVertexCount).toBeLessThan(positions.length / 3)
      // the top's faces stick to the top's vertices
      const topIndices = indices.subarray(0, topTriangleCount * 3)
      expect(Math.max(...topIndices)).toBe(topVertexCount - 1)
    }
  })

  it('reads the heights off the top vertices', () => {
    const { positions, terrain } = generateIsland(42)
    terrain.heights.forEach((height, vertex) => {
      expect(height).toBe(positions[vertex * 3 + 1])
    })
  })

  it('gives flat ground no slope', () => {
    for (const seed of SEEDS) {
      const flat = generateIsland(seed, {
        ...DEFAULT_PARAMS,
        plateauHeight: 0,
        riverCount: 0,
      })
      for (const slope of flat.terrain.slopes) expect(slope).toBe(0)

      // the round plateau runs 3.3 out at the defaults, and a vertex's faces
      // don't reach much more than a point spacing past it
      const { positions, terrain } = generateIsland(seed, ROUND)
      const distances = topDistances(positions, terrain.topVertexCount)
      distances.forEach((distance, vertex) => {
        if (distance < 2.5) expect(terrain.slopes[vertex]).toBeLessThan(1e-3)
      })
    }
  })

  it('follows the slope down through the edge band', () => {
    for (const seed of SEEDS) {
      for (const plateauHeight of [1, 3]) {
        const params = { ...ROUND, plateauHeight }
        const { positions, terrain } = generateIsland(seed, params)
        const distances = topDistances(positions, terrain.topVertexCount)
        distances.forEach((distance, vertex) => {
          // the middle of the band, where it's nearly straight. each vertex
          // normal still averages faces about a point spacing either way, and
          // over ten seeds that put them up to a tenth off
          if (distance < 4.4 || distance > 4.9) return
          const expected = falloffSlope(distance, params)
          const error = Math.abs(terrain.slopes[vertex] - expected)
          expect(error).toBeLessThan(expected * 0.2)
        })
      }
    }
  })

  it('gets steeper as the same ground gets taller', () => {
    for (const seed of SEEDS) {
      const low = generateIsland(seed, { ...ROUND, plateauHeight: 1 })
      const high = generateIsland(seed, { ...ROUND, plateauHeight: 3 })
      low.terrain.slopes.forEach((slope, vertex) => {
        if (slope === 0) return
        expect(high.terrain.slopes[vertex]).toBeGreaterThan(slope)
      })
      expect(Math.max(...high.terrain.slopes)).toBeGreaterThan(45)
    }
  })

  it('puts the rim at no distance from the edge and the rest inside it', () => {
    const spacing =
      DEFAULT_PARAMS.footprintRadius * DEFAULT_PARAMS.topPointSpacing
    for (const seed of SEEDS) {
      const { edgeDistances } = generateIsland(seed).terrain
      edgeDistances.forEach((distance, vertex) => {
        if (vertex < DEFAULT_PARAMS.footprintPoints) {
          expect(distance).toBe(0)
          return
        }
        // topPoints keeps the interior half a spacing clear of the outline
        expect(distance).toBeGreaterThanOrEqual(spacing * 0.5 - 1e-6)
      })
    }
  })

  it('measures the edge distance in from a round outline', () => {
    const radius = ROUND.footprintRadius
    // the outline cuts across the circle between its points, by at most this
    const sag = radius * (1 - Math.cos(Math.PI / ROUND.footprintPoints))
    for (const seed of SEEDS) {
      const { positions, terrain } = generateIsland(seed, ROUND)
      const distances = topDistances(positions, terrain.topVertexCount)
      distances.forEach((distance, vertex) => {
        const expected = radius - distance
        const measured = terrain.edgeDistances[vertex]
        expect(measured).toBeLessThanOrEqual(expected + 1e-5)
        expect(measured).toBeGreaterThanOrEqual(expected - sag - 1e-5)
      })
    }
  })

  it('gives the same metadata for the same seed', () => {
    const first = generateIsland(42).terrain
    const second = generateIsland(42).terrain
    expect(second).toEqual(first)
    expect(generateIsland(43).terrain.slopes).not.toEqual(first.slopes)
  })
})
