import { describe, expect, it } from 'vitest'
import { nearestOnPolyline } from '../channel'
import type { Point2 } from '../footprint'
import { generateIsland, type IslandMesh } from '../island'
import { DEFAULT_PARAMS, type IslandParams } from '../params'
import { createSurfaceLookup } from '../placement'
import type { River } from '../river'
import { blendAlongPath, buildWater } from '../water'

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
  terraced: {
    ...DEFAULT_PARAMS,
    plateauHeight: 2,
    heightNoiseAmplitude: 1.5,
    terraceSteps: 4,
  },
  flat: { ...DEFAULT_PARAMS, plateauHeight: 0 },
}

function pointAt(positions: Float32Array, vertex: number): Point2 {
  return { x: positions[vertex * 3], y: positions[vertex * 3 + 2] }
}

// the water's height straight over each of a river's path vertices
function levelsAlongPath(island: IslandMesh, river: River, flow: number) {
  const water = buildWater(island, flow)!
  const heights = new Map<string, number>()
  for (let vertex = 0; vertex < water.positions.length / 3; vertex++) {
    const { x, y } = pointAt(water.positions, vertex)
    heights.set(`${x},${y}`, water.positions[vertex * 3 + 1])
  }
  return river.path.map((vertex) => {
    const { x, y } = pointAt(island.positions, vertex)
    return heights.get(`${x},${y}`)
  })
}

// the islands that got at least one river
function islandsWithRivers(params: IslandParams) {
  return SEEDS.map((seed) => ({
    seed,
    island: generateIsland(seed, params),
  })).filter(({ island }) => island.rivers.length > 0)
}

describe('river water', () => {
  for (const [name, params] of Object.entries(PARAM_SETS)) {
    describe(`with the ${name} params`, () => {
      const islands = islandsWithRivers(params)

      it('comes with some of the islands', () => {
        expect(islands.length).toBeGreaterThan(SEEDS.length / 2)
      })

      it('stays under the banks everywhere', () => {
        for (const { seed, island } of islands) {
          const rivers = island.rivers.map(({ path, banks }) => ({
            middle: path.map((vertex) => pointAt(island.positions, vertex)),
            banks,
          }))
          for (const flow of [0.3, 1]) {
            const { positions } = buildWater(island, flow)!
            for (let vertex = 0; vertex < positions.length / 3; vertex++) {
              const point = pointAt(positions, vertex)
              // the river it belongs to, the others are well away
              const { middle, banks } = rivers.reduce((nearest, river) =>
                nearestOnPolyline(point, river.middle).distance <
                nearestOnPolyline(point, nearest.middle).distance
                  ? river
                  : nearest,
              )
              const bank = blendAlongPath(middle, banks, point)
              expect(
                positions[vertex * 3 + 1],
                `seed ${seed} flow ${flow} vertex ${vertex}`,
              ).toBeLessThan(bank)
            }
          }
        }
      })

      it('sits on the ground or over it', () => {
        for (const { seed, island } of islands) {
          const ground = createSurfaceLookup(island)
          const { positions } = buildWater(island, 1)!
          for (let vertex = 0; vertex < positions.length / 3; vertex++) {
            const under = ground.heightAt(pointAt(positions, vertex))
            expect(
              positions[vertex * 3 + 1],
              `seed ${seed} vertex ${vertex}`,
            ).toBeGreaterThanOrEqual(under - TOLERANCE)
          }
        }
      })

      it('drops all the way along the path', () => {
        for (const { seed, island } of islands) {
          for (const river of island.rivers) {
            const levels = levelsAlongPath(island, river, 1)
            for (let step = 1; step < levels.length; step++) {
              expect(levels[step], `seed ${seed} step ${step}`).toBeLessThan(
                levels[step - 1]!,
              )
            }
          }
        }
      })

      it('faces up', () => {
        for (const { seed, island } of islands) {
          const { positions, normals, indices } = buildWater(island, 1)!
          expect(indices.length, `seed ${seed}`).toBeGreaterThan(0)
          expect(normals.every(Number.isFinite), `seed ${seed}`).toBe(true)
          for (let start = 0; start < indices.length; start += 3) {
            const [a, b, c] = [...indices.subarray(start, start + 3)].map(
              (vertex) => pointAt(positions, vertex),
            )
            const upward = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y)
            expect(upward, `seed ${seed}`).toBeGreaterThanOrEqual(0)
          }
        }
      })
    })
  }

  it('measures each vertex down its river from the source', () => {
    for (const { seed, island } of islandsWithRivers(DEFAULT_PARAMS)) {
      const { positions, distances } = buildWater(island, 1)!
      expect(distances).toHaveLength(positions.length / 3)
      const byPoint = new Map<string, number>()
      for (let vertex = 0; vertex < distances.length; vertex++) {
        const { x, y } = pointAt(positions, vertex)
        byPoint.set(`${x},${y}`, distances[vertex])
      }
      for (const river of island.rivers) {
        const path = river.path.map((vertex) =>
          pointAt(island.positions, vertex),
        )
        let length = 0
        for (let step = 1; step < path.length; step++) {
          length += Math.hypot(
            path[step].x - path[step - 1].x,
            path[step].y - path[step - 1].y,
          )
        }
        const atSource = byPoint.get(`${path[0].x},${path[0].y}`)!
        const atOutlet = byPoint.get(`${path.at(-1)!.x},${path.at(-1)!.y}`)!
        expect(atSource, `seed ${seed}`).toBe(0)
        expect(atOutlet, `seed ${seed}`).toBeCloseTo(length, 4)
      }
      for (const distance of distances) {
        expect(distance).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('rises with the flow', () => {
    for (const { seed, island } of islandsWithRivers(DEFAULT_PARAMS)) {
      for (const river of island.rivers) {
        const low = levelsAlongPath(island, river, 0.4)
        const high = levelsAlongPath(island, river, 1)
        low.forEach((level, step) => {
          expect(level, `seed ${seed} step ${step}`).toBeLessThan(high[step]!)
        })
      }
    }
  })

  it('is gone with no flow or no river', () => {
    for (const seed of SEEDS) {
      expect(buildWater(generateIsland(seed), 0)).toBeUndefined()
      const dry = generateIsland(seed, { ...DEFAULT_PARAMS, maxRivers: 0 })
      expect(buildWater(dry, 1)).toBeUndefined()
    }
  })

  it('is the same every time for the same island', () => {
    for (const seed of [0, 42, 4294967295]) {
      expect(buildWater(generateIsland(seed), 0.7)).toEqual(
        buildWater(generateIsland(seed), 0.7),
      )
    }
  })
})
