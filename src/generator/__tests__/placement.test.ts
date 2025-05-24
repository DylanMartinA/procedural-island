import { describe, expect, it } from 'vitest'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS } from '../params'
import type { IslandMesh } from '../island'
import { placeOnIsland } from '../placement'
import { createRng } from '../random'
import { ZONE_LIMITS, type Zone } from '../zones'

const SEEDS = [1, 2, 3, 42, 1000]

function place(island: IslandMesh) {
  return placeOnIsland(island, createRng(island.rngState))
}

describe('placement normals', () => {
  it('are unit length and point up', () => {
    for (const seed of SEEDS) {
      for (const terraceSteps of [0, 4]) {
        const island = generateIsland(seed, { ...DEFAULT_PARAMS, terraceSteps })
        for (const { normal } of place(island)) {
          expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 6)
          expect(normal.y).toBeGreaterThan(0)
        }
      }
    }
  })

  it('point straight up on a flat top', () => {
    const island = generateIsland(42, { ...DEFAULT_PARAMS, plateauHeight: 0 })
    for (const { normal } of place(island)) {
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
    for (let seed = 0; seed < 40; seed++) {
      for (const terraceSteps of [0, 3, 6]) {
        const params = { ...DEFAULT_PARAMS, terraceSteps }
        for (const { normal, zone } of place(generateIsland(seed, params))) {
          const limit = steepest[zone]
          if (limit === undefined) continue
          const faceSlope = (Math.acos(normal.y) * 180) / Math.PI
          expect(faceSlope).toBeLessThanOrEqual(limit)
        }
      }
    }
  })
})
