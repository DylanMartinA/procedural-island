import { describe, expect, it } from 'vitest'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS } from '../params'
import { placeOnIsland } from '../placement'

const SEEDS = [1, 2, 3, 42, 1000]

describe('placement normals', () => {
  it('are unit length and point up', () => {
    for (const seed of SEEDS) {
      for (const terraceSteps of [0, 4]) {
        const island = generateIsland(seed, { ...DEFAULT_PARAMS, terraceSteps })
        for (const { normal } of placeOnIsland(island)) {
          expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1, 6)
          expect(normal.y).toBeGreaterThan(0)
        }
      }
    }
  })

  it('point straight up on a flat top', () => {
    const island = generateIsland(42, { ...DEFAULT_PARAMS, plateauHeight: 0 })
    for (const { normal } of placeOnIsland(island)) {
      // the sideways parts can come out as -0
      expect(Math.abs(normal.x) + Math.abs(normal.z)).toBe(0)
      expect(normal.y).toBe(1)
    }
  })
})
