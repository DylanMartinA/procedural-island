import { describe, expect, it } from 'vitest'
import { generateIsland, type IslandMesh } from '../island'
import { DEFAULT_PARAMS, type IslandParams } from '../params'
import { createSurfaceLookup } from '../placement'
import {
  MAX_INLET_DEPTH,
  SOURCE_MIN_HEIGHT,
  SOURCE_MIN_INSET,
  type River,
} from '../river'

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

type Found = {
  seed: number
  island: IslandMesh
  river: River
  // the same island with no river carved into it
  uncut: IslandMesh
}

function riversOf(params: IslandParams) {
  const found: Found[] = []
  for (const seed of SEEDS) {
    const island = generateIsland(seed, params)
    const uncut = generateIsland(seed, { ...params, maxRivers: 0 })
    for (const river of island.rivers) {
      found.push({ seed, island, river, uncut })
    }
  }
  return found
}

function pointAt(island: IslandMesh, vertex: number) {
  return {
    x: island.positions[vertex * 3],
    y: island.positions[vertex * 3 + 2],
  }
}

// along the ground the river runs over, before it was carved
function heightChanges({ island, river, uncut }: Found) {
  const ground = createSurfaceLookup(uncut)
  const heights = river.path.map((vertex) =>
    ground.heightAt(pointAt(island, vertex)),
  )
  let climb = 0
  let drop = 0
  let downhillSteps = 0
  for (let step = 1; step < heights.length; step++) {
    const change = heights[step] - heights[step - 1]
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

      it('turn up on some of the islands', () => {
        expect(rivers.length).toBeGreaterThan(SEEDS.length / 2)
      })

      it('keep their outlets out of inlets narrower than they are', () => {
        for (const { seed, island, river } of rivers) {
          const { positions, terrain } = island
          const rimCount = terrain.rimVertexCount
          const ringCount = Math.floor(
            (positions.length / 3 - terrain.topVertexCount) / rimCount,
          )
          const outlet = river.path[river.path.length - 1]
          const before = pointAt(island, (outlet + rimCount - 1) % rimCount)
          const after = pointAt(island, (outlet + 1) % rimCount)
          const length = Math.hypot(after.x - before.x, after.y - before.y)
          const across = {
            x: (after.x - before.x) / length,
            y: (after.y - before.y) / length,
          }
          const here = pointAt(island, outlet)
          const cliff = [
            ...Array(rimCount).keys(),
            ...Array.from(
              { length: ringCount * rimCount },
              (_, index) => terrain.topVertexCount + index,
            ),
          ]
          for (const vertex of cliff) {
            const { x, y } = pointAt(island, vertex)
            const sideways = (x - here.x) * across.x + (y - here.y) * across.y
            if (Math.abs(sideways) > river.width / 2) continue
            const ahead = (x - here.x) * across.y - (y - here.y) * across.x
            expect(ahead, `seed ${seed} vertex ${vertex}`).toBeLessThanOrEqual(
              MAX_INLET_DEPTH + TOLERANCE,
            )
          }
        }
      })

      it('start high up and well in from the rim', () => {
        for (const { seed, island, river, uncut } of rivers) {
          const { heights, edgeDistances } = uncut.terrain
          const source = pointAt(island, river.path[0])
          const height = createSurfaceLookup(uncut).heightAt(source)
          expect(height, `seed ${seed}`).toBeGreaterThanOrEqual(
            SOURCE_MIN_HEIGHT * Math.max(...heights) - TOLERANCE,
          )
          expect(
            island.terrain.edgeDistances[river.path[0]],
            `seed ${seed}`,
          ).toBeGreaterThanOrEqual(
            SOURCE_MIN_INSET * Math.max(...edgeDistances) - TOLERANCE,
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
        for (const found of rivers) {
          const { climb, drop, downhillSteps } = heightChanges(found)
          expect(climb, `seed ${found.seed}`).toBeLessThan(drop)
          steps += found.river.path.length - 1
          downhill += downhillSteps
        }
        expect(downhill / steps).toBeGreaterThan(0.75)
      })
    })
  }

  it('climb out of hollows to reach the rim', () => {
    const climbing = riversOf(DEFAULT_PARAMS).filter(
      (found) => heightChanges(found).climb > 0,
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
      for (const { path } of island.rivers) {
        const end = path[path.length - 1]
        expect(end).toBeLessThan(island.terrain.rimVertexCount)
      }
    }
  })

  it('come as many as the river stream draws, up to the most allowed', () => {
    for (const maxRivers of [1, 2]) {
      const counts = new Set<number>()
      for (const seed of SEEDS) {
        const params = { ...DEFAULT_PARAMS, maxRivers }
        const count = generateIsland(seed, params).rivers.length
        expect(count, `seed ${seed}`).toBeLessThanOrEqual(maxRivers)
        counts.add(count)
      }
      expect(counts.size, `at most ${maxRivers}`).toBe(maxRivers + 1)
    }
  })

  it('keep the first river where it was however many are allowed', () => {
    let compared = 0
    for (const seed of SEEDS) {
      const islands = [1, 2].map((maxRivers) =>
        generateIsland(seed, { ...DEFAULT_PARAMS, maxRivers }),
      )
      if (islands.some((island) => island.rivers.length === 0)) continue
      const [one, two] = islands.map((island) =>
        island.rivers[0].path.flatMap((vertex) => [
          ...island.positions.subarray(vertex * 3, vertex * 3 + 3),
        ]),
      )
      expect(two, `seed ${seed}`).toEqual(one)
      compared++
    }
    expect(compared).toBeGreaterThan(0)
  })

  it('are the same every time for the same seed', () => {
    for (const seed of [0, 42, 4294967295]) {
      expect(generateIsland(seed).rivers).toEqual(generateIsland(seed).rivers)
    }
  })

  it('are left out with none allowed', () => {
    const params = { ...DEFAULT_PARAMS, maxRivers: 0 }
    expect(generateIsland(42, params).rivers).toEqual([])
  })
})
