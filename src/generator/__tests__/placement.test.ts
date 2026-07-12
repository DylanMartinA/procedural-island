import { describe, expect, it } from 'vitest'
import { nearestOnPolyline } from '../channel'
import type { Point2 } from '../footprint'
import { generateIsland, type IslandMesh } from '../island'
import { DEFAULT_PARAMS, type IslandParams } from '../params'
import { createSurfaceLookup, placeOnIsland } from '../placement'
import { createRng } from '../random'
import { ZONE_LIMITS, type Zone } from '../zones'

const SEEDS = [1, 2, 3, 42, 1000]

function place(seed: number, params: IslandParams = DEFAULT_PARAMS) {
  return placeOnIsland(generateIsland(seed, params), seed)
}

describe('placement normals', () => {
  it('are unit length and point up', () => {
    for (const seed of SEEDS) {
      for (const terraceSteps of [0, 4]) {
        const params = { ...DEFAULT_PARAMS, terraceSteps }
        for (const { normal } of place(seed, params)) {
          expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 6)
          expect(normal.y).toBeGreaterThan(0)
        }
      }
    }
  })

  it('point straight up on a flat top', () => {
    const params = { ...DEFAULT_PARAMS, plateauHeight: 0, maxRivers: 0 }
    for (const { normal } of place(42, params)) {
      // the sideways parts can come out as -0
      expect(Math.abs(normal.x) + Math.abs(normal.z)).toBe(0)
      expect(normal.y).toBe(1)
    }
  })
})

describe('placement zones', () => {
  // the steepest face each zone that takes anything can sit on
  const steepest: Partial<Record<Zone, number>> = {
    open: ZONE_LIMITS.rockySlope,
    rocky: ZONE_LIMITS.steepSlope,
  }

  it('never put anything on a face steeper than its zone allows', () => {
    for (let seed = 0; seed < 10; seed++) {
      for (const terraceSteps of [0, 3, 6]) {
        const params = { ...DEFAULT_PARAMS, terraceSteps }
        for (const { normal, zone } of place(seed, params)) {
          const limit = steepest[zone]
          if (limit === undefined) continue
          const faceSlope = (Math.acos(normal.y) * 180) / Math.PI
          expect(faceSlope).toBeLessThanOrEqual(limit)
        }
      }
    }
  })
})

describe('river placements', () => {
  it('are the ones in a river or on its banks', () => {
    let inRiver = 0
    for (const seed of SEEDS) {
      const island = generateIsland(seed)
      const { positions } = island
      const rivers = island.rivers.map(({ path, reach }) => ({
        middle: path.map((vertex) => ({
          x: positions[vertex * 3],
          y: positions[vertex * 3 + 2],
        })),
        reach,
      }))
      for (const { position, zone } of placeOnIsland(island, seed)) {
        const point = { x: position.x, y: position.z }
        const near = rivers.some(
          ({ middle, reach }) =>
            nearestOnPolyline(point, middle).distance < reach,
        )
        expect(zone === 'river', `seed ${seed}`).toBe(near)
        if (near) inRiver++
      }
    }
    expect(inRiver).toBeGreaterThan(0)
  })

  it('are left out with rivers off', () => {
    for (const seed of SEEDS) {
      const params = { ...DEFAULT_PARAMS, maxRivers: 0 }
      const zones = place(seed, params).map(({ zone }) => zone)
      expect(zones).not.toContain('river')
    }
  })
})

describe('placement stream', () => {
  it('leaves placements where they were when the outline stays the same', () => {
    // all of these change the terrain's draws or heights, none the footprint
    const changes: Partial<IslandParams>[] = [
      { topPointSpacing: 0.06 },
      { heightNoiseAmplitude: 0.3 },
      { terraceSteps: 3 },
      { undersideRingCount: 12 },
    ]
    for (const seed of SEEDS) {
      const spots = place(seed).map(({ position }) => [position.x, position.z])
      for (const change of changes) {
        const moved = place(seed, { ...DEFAULT_PARAMS, ...change })
        expect(moved.map(({ position }) => [position.x, position.z])).toEqual(
          spots,
        )
      }
    }
  })
})

// the first top triangle in index order with no negative weight, or failing
// that the one with the largest smallest weight
function walkAllTriangles(island: IslandMesh, point: Point2) {
  const { positions, indices, terrain } = island
  let best = 0
  let bestWeight = -Infinity
  for (let triangle = 0; triangle < terrain.topTriangleCount; triangle++) {
    const [aX, aZ, bX, bZ, cX, cZ] = [0, 1, 2].flatMap((corner) => {
      const vertex = indices[triangle * 3 + corner] * 3
      return [positions[vertex] - point.x, positions[vertex + 2] - point.y]
    })
    const weights = [bX * cZ - bZ * cX, cX * aZ - cZ * aX, aX * bZ - aZ * bX]
    const area = weights[0] + weights[1] + weights[2]
    const smallest = Math.min(...weights.map((weight) => weight / area))
    if (smallest <= bestWeight) continue
    best = triangle
    bestWeight = smallest
    if (smallest >= 0) break
  }
  return best
}

describe('surface lookup', () => {
  it('finds the same triangle as walking all of them', () => {
    for (const seed of SEEDS) {
      const island = generateIsland(seed, {
        ...DEFAULT_PARAMS,
        footprintRadius: 12,
      })
      const surface = createSurfaceLookup(island)
      const { positions, terrain } = island
      const pick = createRng(seed)
      const points: Point2[] = []
      // on and off the island
      for (let index = 0; index < 300; index++) {
        points.push({ x: pick.range(-24, 24), y: pick.range(-24, 24) })
      }
      // right on vertices, where several triangles tie
      for (let vertex = 0; vertex < terrain.topVertexCount; vertex += 7) {
        points.push({ x: positions[vertex * 3], y: positions[vertex * 3 + 2] })
      }
      for (const point of points) {
        expect(surface.triangleAt(point)).toBe(walkAllTriangles(island, point))
      }
    }
  })
})
