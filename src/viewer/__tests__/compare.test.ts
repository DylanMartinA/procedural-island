import type { Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS } from '../../generator/params'
import { createCompareGrid } from '../compare'

// furthest any vertex gets from the island's own axis
function reachOf(island: Mesh) {
  const positions = island.geometry.getAttribute('position')
  let reach = 0
  for (let vertex = 0; vertex < positions.count; vertex++) {
    reach = Math.max(
      reach,
      Math.hypot(positions.getX(vertex), positions.getZ(vertex)),
    )
  }
  return reach
}

describe('compare grid', () => {
  it('keeps spinning islands clear of each other at any radius', () => {
    for (const footprintRadius of [2, 6, 16]) {
      const grid = createCompareGrid()
      grid.update(0, { ...DEFAULT_PARAMS, footprintRadius })
      const discs = grid.islands.map((island) => ({
        x: island.position.x,
        z: island.position.z,
        reach: reachOf(island),
      }))
      discs.forEach((disc, index) => {
        for (const other of discs.slice(index + 1)) {
          const distance = Math.hypot(other.x - disc.x, other.z - disc.z)
          expect(distance).toBeGreaterThan(disc.reach + other.reach)
        }
      })
    }
  })

  it('bounds everything the islands sweep through', () => {
    const grid = createCompareGrid()
    grid.update(0, { ...DEFAULT_PARAMS, footprintRadius: 16 })
    for (const island of grid.islands) {
      const reach = reachOf(island)
      island.geometry.computeBoundingBox()
      const { min, max } = island.geometry.boundingBox!
      const { x, z } = island.position
      expect(grid.bounds.min.x).toBeLessThanOrEqual(x - reach)
      expect(grid.bounds.max.x).toBeGreaterThanOrEqual(x + reach)
      expect(grid.bounds.min.z).toBeLessThanOrEqual(z - reach)
      expect(grid.bounds.max.z).toBeGreaterThanOrEqual(z + reach)
      expect(grid.bounds.min.y).toBeLessThanOrEqual(min.y)
      expect(grid.bounds.max.y).toBeGreaterThanOrEqual(max.y)
    }
  })

  it('lays the grid out again when the islands change size', () => {
    const grid = createCompareGrid()
    grid.update(0, DEFAULT_PARAMS)
    const width = grid.bounds.max.x - grid.bounds.min.x
    grid.update(0, { ...DEFAULT_PARAMS, footprintRadius: 12 })
    // not exactly double, the underside noise is read in world units
    const doubled = grid.bounds.max.x - grid.bounds.min.x
    expect(doubled / width).toBeCloseTo(2, 1)
  })
})
