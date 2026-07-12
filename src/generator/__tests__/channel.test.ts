import { describe, expect, it } from 'vitest'
import { flipFlatTriangles } from '../channel'
import type { Point2 } from '../footprint'
import { generateIsland, type IslandMesh } from '../island'
import { DEFAULT_PARAMS, type IslandParams } from '../params'
import { createSurfaceLookup } from '../placement'

const SEEDS = Array.from({ length: 30 }, (_, seed) => seed)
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

// one underside ring well in from the rim, so the side wall runs a long way
// in under the top
const THIN: IslandParams = {
  ...DEFAULT_PARAMS,
  footprintRadius: 2,
  undersideRingCount: 1,
  undersideDepthRatio: 0.25,
}

function pointAt(island: IslandMesh, vertex: number): Point2 {
  return {
    x: island.positions[vertex * 3],
    y: island.positions[vertex * 3 + 2],
  }
}

function heightAt(island: IslandMesh, vertex: number) {
  return island.positions[vertex * 3 + 1]
}

// every stretch of the river's middle within reach of the point, nearest
// first
function stretchesNear(point: Point2, middle: Point2[], reach: number) {
  const near: { stretch: number; distance: number }[] = []
  for (let stretch = 0; stretch + 1 < middle.length; stretch++) {
    const start = middle[stretch]
    const end = middle[stretch + 1]
    const edgeX = end.x - start.x
    const edgeY = end.y - start.y
    const along = Math.min(
      Math.max(
        ((point.x - start.x) * edgeX + (point.y - start.y) * edgeY) /
          (edgeX * edgeX + edgeY * edgeY),
        0,
      ),
      1,
    )
    const distance = Math.hypot(
      start.x + along * edgeX - point.x,
      start.y + along * edgeY - point.y,
    )
    if (distance <= reach) near.push({ stretch, distance })
  }
  return near.sort((a, b) => a.distance - b.distance)
}

// how far the underside sits over the vertex at its spot, if anywhere. the
// top is the first topTriangleCount triangles, everything after hangs below
function undersideOver(island: IslandMesh, vertex: number) {
  const { positions, indices, terrain } = island
  const { x, y } = pointAt(island, vertex)
  let highest = -Infinity
  for (
    let start = terrain.topTriangleCount * 3;
    start < indices.length;
    start += 3
  ) {
    const corners = [...indices.subarray(start, start + 3)]
    if (corners.includes(vertex)) continue
    const [a, b, c] = corners.map((corner) => pointAt(island, corner))
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
    // edge on from above, nothing to stand over
    if (Math.abs(area) < 1e-12) continue
    const weights = [
      ((b.x - x) * (c.y - y) - (c.x - x) * (b.y - y)) / area,
      ((c.x - x) * (a.y - y) - (a.x - x) * (c.y - y)) / area,
      ((a.x - x) * (b.y - y) - (b.x - x) * (a.y - y)) / area,
    ]
    if (weights.some((weight) => weight < -1e-9)) continue
    let height = 0
    corners.forEach((corner, index) => {
      height += positions[corner * 3 + 1] * weights[index]
    })
    highest = Math.max(highest, height)
  }
  return highest - heightAt(island, vertex)
}

// every river on each island, with the island it's on
function riversOn(seeds: number[], params: IslandParams) {
  return seeds.flatMap((seed) => {
    const island = generateIsland(seed, params)
    return island.rivers.map((river) => ({ seed, island, river }))
  })
}

describe('river channels', () => {
  for (const [name, params] of Object.entries(PARAM_SETS)) {
    describe(`with the ${name} params`, () => {
      const rivers = riversOn(SEEDS, params)

      it('turn up on some of the islands', () => {
        expect(rivers.length).toBeGreaterThan(SEEDS.length / 2)
      })

      it('keep their banks off each other on the same island', () => {
        for (const { seed, island, river } of rivers) {
          const middle = river.path.map((vertex) => pointAt(island, vertex))
          for (const other of island.rivers) {
            if (other === river) continue
            for (const vertex of other.path) {
              const { distance } = stretchesNear(
                pointAt(island, vertex),
                middle,
                Infinity,
              )[0]
              expect(distance, `seed ${seed}`).toBeGreaterThan(2 * river.reach)
            }
          }
        }
      })

      it('have a bed that keeps dropping all the way out over the rim', () => {
        for (const { seed, island, river } of rivers) {
          const { path } = river
          for (let step = 1; step < path.length; step++) {
            expect(
              heightAt(island, path[step]),
              `seed ${seed} step ${step}`,
            ).toBeLessThan(heightAt(island, path[step - 1]))
          }
        }
      })

      it('never come back within a width of themselves', () => {
        const width = params.riverWidth * params.footprintRadius
        for (const { seed, island, river } of rivers) {
          const middle = river.path.map((vertex) => pointAt(island, vertex))
          middle.forEach((point, index) => {
            for (const later of middle.slice(index + 3)) {
              expect(
                Math.hypot(later.x - point.x, later.y - point.y),
                `seed ${seed} from ${index}`,
              ).toBeGreaterThanOrEqual(width)
            }
          })
        }
      })

      it('have nothing near them lower than the bed', () => {
        const width = params.riverWidth * params.footprintRadius
        for (const { seed, island, river } of rivers) {
          const { path } = river
          const middle = path.map((vertex) => pointAt(island, vertex))
          const onPath = new Set(path)
          for (
            let vertex = 0;
            vertex < island.terrain.topVertexCount;
            vertex++
          ) {
            if (onPath.has(vertex)) continue
            const near = stretchesNear(pointAt(island, vertex), middle, width)
            if (near.length === 0) continue
            // where the river doubles back, the ground between the two arms
            // is bank to both and can sit under the higher one's bed
            const stretches = near.map(({ stretch }) => stretch)
            if (Math.max(...stretches) - Math.min(...stretches) >= 3) continue
            // the lower end of the stretch, the bed's lowest along it
            const bed = heightAt(island, path[near[0].stretch + 1])
            expect(
              heightAt(island, vertex),
              `seed ${seed} vertex ${vertex}`,
            ).toBeGreaterThanOrEqual(bed)
          }
        }
      })

      it('are cut down into the ground', () => {
        for (const { seed, island, river } of rivers) {
          const uncut = createSurfaceLookup(
            generateIsland(seed, { ...params, maxRivers: 0 }),
          )
          for (const vertex of river.path) {
            const ground = uncut.heightAt(pointAt(island, vertex))
            expect(
              heightAt(island, vertex),
              `seed ${seed} vertex ${vertex}`,
            ).toBeLessThan(ground)
          }
        }
      })
    })
  }

  for (const [name, params] of Object.entries({
    defaults: DEFAULT_PARAMS,
    thin: THIN,
  })) {
    it(`notch the rim above the underside's first ring with the ${name} params`, () => {
      for (const seed of SEEDS) {
        const island = generateIsland(seed, params)
        const { topVertexCount, rimVertexCount } = island.terrain
        const firstRing = -heightAt(island, topVertexCount)
        for (const { path } of island.rivers) {
          expect(heightAt(island, path[path.length - 1])).toBeLessThan(0)
        }
        for (let vertex = 0; vertex < rimVertexCount; vertex++) {
          expect(
            heightAt(island, vertex),
            `seed ${seed} vertex ${vertex}`,
          ).toBeGreaterThanOrEqual(-firstRing / 2 - TOLERANCE)
        }
      }
    })
  }

  it('keep the top over the underside where the side wall runs far in', () => {
    for (const seed of SEEDS) {
      const island = generateIsland(seed, THIN)
      for (let vertex = 0; vertex < island.terrain.topVertexCount; vertex++) {
        if (heightAt(island, vertex) >= 0) continue
        expect(
          undersideOver(island, vertex),
          `seed ${seed} vertex ${vertex}`,
        ).toBeLessThan(TOLERANCE)
      }
    }
  })

  it('have a bed as wide as the river width', () => {
    for (const riverWidth of [0.08, 0.24]) {
      const params = { ...DEFAULT_PARAMS, riverWidth }
      const halfWidth = (riverWidth * params.footprintRadius) / 2
      for (const { seed, island, river } of riversOn(SEEDS, params)) {
        const middle = river.path.map((vertex) => pointAt(island, vertex))
        let widest = 0
        for (const vertex of river.bed) {
          const near = stretchesNear(pointAt(island, vertex), middle, Infinity)
          widest = Math.max(widest, near[0].distance)
        }
        expect(widest, `seed ${seed}`).toBeCloseTo(halfWidth, 6)
      }
    }
  })

  it('cut deeper with a bigger river depth', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const [shallow, deep] = [0.2, 0.6].map((riverDepth) => {
        const island = generateIsland(seed, { ...DEFAULT_PARAMS, riverDepth })
        return island.rivers.map(({ path }) => heightAt(island, path[0]))
      })
      // by the difference in depth, unless the floor easing the bed out to
      // the rim is what holds it up there
      shallow.forEach((source, river) => {
        const deeper = source - deep[river]
        expect(deeper, `seed ${seed}`).toBeGreaterThan(0)
        expect(deeper, `seed ${seed}`).toBeLessThanOrEqual(0.4 + TOLERANCE)
      })
    }
  })

  it('leave the outline and the underside where they were', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const withRiver = generateIsland(seed)
      const without = generateIsland(seed, { ...DEFAULT_PARAMS, maxRivers: 0 })
      const { topVertexCount, rimVertexCount } = withRiver.terrain
      for (let vertex = 0; vertex < rimVertexCount; vertex++) {
        expect(pointAt(withRiver, vertex)).toEqual(pointAt(without, vertex))
      }
      expect(withRiver.positions.subarray(topVertexCount * 3)).toEqual(
        without.positions.subarray(without.terrain.topVertexCount * 3),
      )
    }
  })
})

describe('flipFlatTriangles', () => {
  it('flips the edge a point lies on into the triangle across it', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: -1 },
    ]
    const flipped = flipFlatTriangles(points, [
      [0, 1, 2],
      [1, 0, 3],
    ])
    expect(flipped).toEqual([
      [0, 3, 2],
      [3, 1, 2],
    ])
  })

  it('leaves triangles with area alone', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 1, y: 0.01 },
      { x: 1, y: -1 },
    ]
    const triangles: [number, number, number][] = [
      [0, 1, 2],
      [1, 0, 3],
    ]
    expect(flipFlatTriangles(points, triangles)).toEqual(triangles)
  })
})
