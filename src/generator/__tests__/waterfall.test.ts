import { describe, expect, it } from 'vitest'
import { generateIsland, type IslandMesh } from '../island'
import { DEFAULT_PARAMS, type IslandParams } from '../params'
import { riverLevels } from '../water'
import { buildWaterfalls, FALL_DISTANCE, type Waterfalls } from '../waterfall'

const SEEDS = Array.from({ length: 20 }, (_, seed) => seed)
// float32 positions
const TOLERANCE = 1e-5

const PARAM_SETS: Record<string, IslandParams> = {
  defaults: DEFAULT_PARAMS,
  small: { ...DEFAULT_PARAMS, footprintRadius: 2 },
  large: {
    ...DEFAULT_PARAMS,
    footprintRadius: 14,
    footprintElongation: 2,
    footprintLobeChance: 1,
  },
  // a ledge every other ring, and the most the rings and tips can wobble out
  ledged: {
    ...DEFAULT_PARAMS,
    undersideRingCount: 32,
    undersideNoiseShare: 0.45,
    undersideNoiseFrequency: 2,
  },
  shallow: {
    ...DEFAULT_PARAMS,
    undersideRingCount: 1,
    undersideDepthRatio: 0.25,
  },
}

type Vec = [number, number, number]

function vertexOf(positions: Float32Array, vertex: number): Vec {
  return [
    positions[vertex * 3],
    positions[vertex * 3 + 1],
    positions[vertex * 3 + 2],
  ]
}

function subtract(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: Vec, b: Vec): Vec {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

function dot(a: Vec, b: Vec) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

// moller-trumbore, with the segment and the triangle both open so touching
// doesn't count
function segmentCrosses(from: Vec, to: Vec, [a, b, c]: Vec[]) {
  const direction = subtract(to, from)
  const edgeB = subtract(b, a)
  const edgeC = subtract(c, a)
  const normal = cross(direction, edgeC)
  const determinant = dot(edgeB, normal)
  if (Math.abs(determinant) < 1e-12) return false
  const offset = subtract(from, a)
  const u = dot(offset, normal) / determinant
  if (u <= 1e-9 || u >= 1 - 1e-9) return false
  const turned = cross(offset, edgeB)
  const v = dot(direction, turned) / determinant
  if (v <= 1e-9 || u + v >= 1 - 1e-9) return false
  const along = dot(edgeC, turned) / determinant
  return along > 1e-9 && along < 1 - 1e-9
}

function trianglesOf({ positions, indices }: IslandMesh | Waterfalls) {
  const triangles: Vec[][] = []
  for (let start = 0; start < indices.length; start += 3) {
    triangles.push(
      [0, 1, 2].map((corner) => vertexOf(positions, indices[start + corner])),
    )
  }
  return triangles
}

// two triangles cross when an edge of one goes through the other
function crossesIsland(island: IslandMesh, falls: Waterfalls) {
  const fallTriangles = trianglesOf(falls)
  const low = [0, 1, 2].map((axis) =>
    Math.min(...fallTriangles.flat().map((point) => point[axis])),
  )
  const high = [0, 1, 2].map((axis) =>
    Math.max(...fallTriangles.flat().map((point) => point[axis])),
  )
  return trianglesOf(island).some((triangle) => {
    const outside = [0, 1, 2].some(
      (axis) =>
        Math.max(...triangle.map((point) => point[axis])) < low[axis] ||
        Math.min(...triangle.map((point) => point[axis])) > high[axis],
    )
    if (outside) return false
    return fallTriangles.some((fall) =>
      [0, 1, 2].some(
        (edge) =>
          segmentCrosses(fall[edge], fall[(edge + 1) % 3], triangle) ||
          segmentCrosses(triangle[edge], triangle[(edge + 1) % 3], fall),
      ),
    )
  })
}

describe('waterfalls', () => {
  for (const [name, params] of Object.entries(PARAM_SETS)) {
    describe(`with the ${name} params`, () => {
      const falls = SEEDS.map((seed) => {
        const island = generateIsland(seed, params)
        return { seed, island, waterfalls: buildWaterfalls(island, seed, 1)! }
      }).filter(({ island }) => island.rivers.length > 0)

      it('come with some of the islands', () => {
        expect(falls.length).toBeGreaterThan(SEEDS.length / 2)
      })

      it('start at the river outlet, at the water level there', () => {
        for (const { seed, island, waterfalls } of falls) {
          // the same number of vertices each, a fall per river in order
          const perFall = waterfalls.alphas.length / island.rivers.length
          island.rivers.forEach((river, index) => {
            const outlet = vertexOf(island.positions, river.path.at(-1)!)
            const levels = riverLevels(island, river, 1)
            const left = vertexOf(waterfalls.positions, index * perFall)
            const right = vertexOf(waterfalls.positions, index * perFall + 1)
            const middle = [0, 1, 2].map(
              (axis) => (left[axis] + right[axis]) / 2,
            )
            expect(middle[1], `seed ${seed}`).toBeCloseTo(levels.at(-1)!, 5)
            const away = Math.hypot(
              middle[0] - outlet[0],
              middle[2] - outlet[2],
            )
            expect(away, `seed ${seed}`).toBeLessThan(river.width)
          })
        }
      })

      it('stay outside the island all the way down', () => {
        for (const { seed, island, waterfalls } of falls) {
          expect(crossesIsland(island, waterfalls), `seed ${seed}`).toBe(false)
        }
      })

      it('face out from the island', () => {
        for (const { seed, island, waterfalls } of falls) {
          const perFall = waterfalls.alphas.length / island.rivers.length
          const { normals } = waterfalls
          for (let vertex = 0; vertex < normals.length / 3; vertex++) {
            const river = island.rivers[Math.floor(vertex / perFall)]
            const outlet = vertexOf(island.positions, river.path.at(-1)!)
            const outward =
              normals[vertex * 3] * outlet[0] +
              normals[vertex * 3 + 2] * outlet[2]
            expect(outward, `seed ${seed}`).toBeGreaterThan(0)
          }
        }
      })

      it('fade out within their distance under the rim', () => {
        for (const { seed, island, waterfalls } of falls) {
          const { positions, alphas, mist } = waterfalls
          const perFall = alphas.length / island.rivers.length
          for (let first = 0; first < alphas.length; first += perFall) {
            const fall = alphas.subarray(first, first + perFall)
            expect(fall[0], `seed ${seed}`).toBe(1)
            expect(fall.at(-1), `seed ${seed}`).toBe(0)
            // a pair per row, top to bottom
            for (let vertex = 2; vertex < fall.length; vertex++) {
              expect(fall[vertex]).toBeLessThanOrEqual(fall[vertex - 2])
            }
          }
          for (const points of [positions, mist]) {
            for (let index = 1; index < points.length; index += 3) {
              expect(points[index], `seed ${seed}`).toBeGreaterThanOrEqual(
                -FALL_DISTANCE - TOLERANCE,
              )
              expect(points[index], `seed ${seed}`).toBeLessThan(0)
            }
          }
        }
      })
    })
  }

  it('are left out with no river or no flow', () => {
    for (const seed of SEEDS) {
      expect(buildWaterfalls(generateIsland(seed), seed, 0)).toBeUndefined()
      const dry = generateIsland(seed, { ...DEFAULT_PARAMS, maxRivers: 0 })
      expect(buildWaterfalls(dry, seed, 1)).toBeUndefined()
    }
  })

  it('are the same every time for the same island and seed', () => {
    for (const seed of [0, 42, 4294967295]) {
      const island = generateIsland(seed)
      expect(buildWaterfalls(island, seed, 0.6)).toEqual(
        buildWaterfalls(island, seed, 0.6),
      )
    }
  })
})
