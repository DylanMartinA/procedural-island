import { describe, expect, it } from 'vitest'
import { generateFootprint, type Point2 } from '../footprint'
import { DEFAULT_PARAMS } from '../params'
import { createRng } from '../random'
import { interiorPoints, topPoints } from '../topPoints'

const SEEDS = [1, 2, 3, 42, 1000]
// stretched hard with big lobes, for outlines with long thin parts
const STRETCHED = {
  ...DEFAULT_PARAMS,
  footprintElongation: 3,
  footprintLobeChance: 1,
  footprintLobeSize: 1,
}

// ray casting, so it doesn't lean on the radius math interiorPoints uses
function insidePolygon(polygon: Point2[], point: Point2) {
  let inside = false
  polygon.forEach((start, index) => {
    const end = polygon[(index + 1) % polygon.length]
    if (start.y > point.y === end.y > point.y) return
    const crossingX =
      start.x + ((point.y - start.y) / (end.y - start.y)) * (end.x - start.x)
    if (point.x < crossingX) inside = !inside
  })
  return inside
}

describe('interiorPoints', () => {
  it('keeps every point strictly inside the footprint', () => {
    for (const params of [DEFAULT_PARAMS, STRETCHED]) {
      for (const seed of SEEDS) {
        const footprint = generateFootprint(createRng(seed), params)
        const points = interiorPoints(footprint, createRng(seed))
        expect(points.length).toBeGreaterThan(100)
        for (const point of points) {
          expect(insidePolygon(footprint, point)).toBe(true)
        }
      }
    }
  })

  it('gives the same points for the same seed', () => {
    const footprint = generateFootprint(createRng(42), DEFAULT_PARAMS)
    const first = interiorPoints(footprint, createRng(42))
    const second = interiorPoints(footprint, createRng(42))
    expect(second).toEqual(first)
  })
})

describe('topPoints', () => {
  it('starts with the outline itself, then the interior', () => {
    for (const seed of SEEDS) {
      const footprint = generateFootprint(createRng(seed), DEFAULT_PARAMS)
      const points = topPoints(footprint, createRng(seed))
      expect(points.slice(0, footprint.length)).toEqual(footprint)
      const interior = interiorPoints(footprint, createRng(seed))
      expect(points.slice(footprint.length)).toEqual(interior)
    }
  })
})
