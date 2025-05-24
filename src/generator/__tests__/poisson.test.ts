import { describe, expect, it } from 'vitest'
import { footprintRadiusAt, generateFootprint, type Point2 } from '../footprint'
import { generateIsland } from '../island'
import { DEFAULT_PARAMS } from '../params'
import { placeOnIsland } from '../placement'
import { poissonDisk } from '../poisson'
import { createRng } from '../random'

const SEEDS = [1, 2, 3, 42, 1000]
const SPACING = 1

function circle(radius: number, pointCount: number) {
  return Array.from({ length: pointCount }, (_, index) => {
    const angle = (index / pointCount) * Math.PI * 2
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
  })
}

function outlines() {
  return [
    circle(5, 64),
    ...SEEDS.map((seed) => generateFootprint(createRng(seed), DEFAULT_PARAMS)),
  ]
}

function inside(outline: Point2[], point: Point2) {
  return Math.hypot(point.x, point.y) < footprintRadiusAt(outline, point)
}

function nearestDistance(samples: Point2[], point: Point2) {
  let nearest = Infinity
  for (const sample of samples) {
    nearest = Math.min(
      nearest,
      Math.hypot(sample.x - point.x, sample.y - point.y),
    )
  }
  return nearest
}

describe('poissonDisk', () => {
  it('keeps every pair of samples at least the spacing apart', () => {
    outlines().forEach((outline, index) => {
      const samples = poissonDisk(outline, createRng(index), SPACING)
      samples.forEach((sample, first) => {
        for (const other of samples.slice(first + 1)) {
          const distance = Math.hypot(other.x - sample.x, other.y - sample.y)
          expect(distance).toBeGreaterThanOrEqual(SPACING)
        }
      })
    })
  })

  it('keeps every sample inside the outline', () => {
    outlines().forEach((outline, index) => {
      const samples = poissonDisk(outline, createRng(index), SPACING)
      for (const sample of samples) expect(inside(outline, sample)).toBe(true)
    })
  })

  it('leaves no big gaps', () => {
    outlines().forEach((outline, index) => {
      const samples = poissonDisk(outline, createRng(index), SPACING)
      let widest = 0
      for (let x = -12; x <= 12; x += 0.2) {
        for (let y = -12; y <= 12; y += 0.2) {
          const point = { x, y }
          if (!inside(outline, point)) continue
          widest = Math.max(widest, nearestDistance(samples, point))
        }
      }
      // candidates only go out to twice the spacing, so a gap wider than that
      // is a patch the sampling never reached. over 200 footprints the widest
      // was about 1.2 spacings, or 1.6 right up against the outline
      expect(widest).toBeLessThan(SPACING * 2)
    })
  })

  it('gives the same samples for the same rng seed', () => {
    for (const outline of outlines()) {
      const first = poissonDisk(outline, createRng(5), SPACING)
      expect(poissonDisk(outline, createRng(5), SPACING)).toEqual(first)
      expect(poissonDisk(outline, createRng(6), SPACING)).not.toEqual(first)
    }
  })
})

describe('placeOnIsland', () => {
  it('gives the same placements for the same island', () => {
    for (const seed of SEEDS) {
      const island = generateIsland(seed)
      const first = placeOnIsland(island, createRng(island.rngState))
      const again = generateIsland(seed)
      expect(placeOnIsland(again, createRng(again.rngState))).toEqual(first)
    }
  })
})
