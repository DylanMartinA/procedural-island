import { describe, expect, it } from 'vitest'
import { generateIsland, type IslandMesh } from '../island'
import { DEFAULT_PARAMS, type IslandParams } from '../params'
import { SOURCE_MIN_HEIGHT, SOURCE_MIN_INSET, type River } from '../river'

const SEEDS = Array.from({ length: 50 }, (_, seed) => seed)
// the metadata is float32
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
}

function riversOf(params: IslandParams) {
  const found: { seed: number; island: IslandMesh; river: River }[] = []
  for (const seed of SEEDS) {
    const island = generateIsland(seed, params)
    for (const river of island.rivers) found.push({ seed, island, river })
  }
  return found
}

function heightChanges(island: IslandMesh, path: number[]) {
  const { heights } = island.terrain
  let climb = 0
  let drop = 0
  let downhillSteps = 0
  for (let step = 1; step < path.length; step++) {
    const change = heights[path[step]] - heights[path[step - 1]]
    if (change > 0) climb += change
    else {
      drop -= change
      downhillSteps++
    }
  }
  return { climb, drop, downhillSteps }
}

describe('river paths', () => {
  for (const [name, params] of Object.entries(PARAM_SETS)) {
    describe(`with the ${name} params`, () => {
      const rivers = riversOf(params)

      it('come with every island', () => {
        expect(rivers).toHaveLength(SEEDS.length)
      })

      it('start high up and well in from the rim', () => {
        for (const { seed, island, river } of rivers) {
          const { heights, edgeDistances } = island.terrain
          const source = river.path[0]
          const peak = Math.max(...heights)
          const deepest = Math.max(...edgeDistances)
          expect(heights[source], `seed ${seed}`).toBeGreaterThanOrEqual(
            SOURCE_MIN_HEIGHT * peak - TOLERANCE,
          )
          expect(edgeDistances[source], `seed ${seed}`).toBeGreaterThanOrEqual(
            SOURCE_MIN_INSET * deepest - TOLERANCE,
          )
        }
      })

      it('end on the rim and only touch it there', () => {
        for (const { seed, island, river } of rivers) {
          const { rimVertexCount } = island.terrain
          const last = river.path.length - 1
          expect(river.path[last], `seed ${seed}`).toBeLessThan(rimVertexCount)
          for (const vertex of river.path.slice(0, last)) {
            expect(vertex, `seed ${seed}`).toBeGreaterThanOrEqual(
              rimVertexCount,
            )
          }
        }
      })

      it('step along edges of the top', () => {
        for (const { seed, island, river } of rivers) {
          const edges = new Set<string>()
          const { indices, terrain } = island
          for (
            let triangle = 0;
            triangle < terrain.topTriangleCount;
            triangle++
          ) {
            const [a, b, c] = indices.subarray(triangle * 3, triangle * 3 + 3)
            for (const [from, to] of [
              [a, b],
              [b, c],
              [c, a],
            ]) {
              edges.add(`${from}-${to}`)
              edges.add(`${to}-${from}`)
            }
          }
          for (let step = 1; step < river.path.length; step++) {
            const edge = `${river.path[step - 1]}-${river.path[step]}`
            expect(edges.has(edge), `seed ${seed} ${edge}`).toBe(true)
          }
        }
      })

      it('drop more than they climb, with most steps downhill', () => {
        let steps = 0
        let downhill = 0
        for (const { seed, island, river } of rivers) {
          const { climb, drop, downhillSteps } = heightChanges(
            island,
            river.path,
          )
          expect(climb, `seed ${seed}`).toBeLessThan(drop)
          steps += river.path.length - 1
          downhill += downhillSteps
        }
        expect(downhill / steps).toBeGreaterThan(0.75)
      })
    })
  }

  it('climb out of hollows to reach the rim', () => {
    const climbing = riversOf(DEFAULT_PARAMS).filter(
      ({ island, river }) => heightChanges(island, river.path).climb > 0,
    )
    expect(climbing.length).toBeGreaterThan(0)
    for (const { seed, island, river } of climbing) {
      const end = river.path[river.path.length - 1]
      expect(end, `seed ${seed}`).toBeLessThan(island.terrain.rimVertexCount)
    }
  })

  it('reach the rim across a flat top', () => {
    const params = { ...DEFAULT_PARAMS, plateauHeight: 0 }
    for (const seed of SEEDS.slice(0, 10)) {
      const island = generateIsland(seed, params)
      const { path } = island.rivers[0]
      expect(path[path.length - 1]).toBeLessThan(island.terrain.rimVertexCount)
    }
  })

  it('are the same every time for the same seed', () => {
    for (const seed of [0, 42, 4294967295]) {
      expect(generateIsland(seed).rivers).toEqual(generateIsland(seed).rivers)
    }
  })

  it('are left out with a river count of 0', () => {
    const params = { ...DEFAULT_PARAMS, riverCount: 0 }
    expect(generateIsland(42, params).rivers).toEqual([])
  })
})
