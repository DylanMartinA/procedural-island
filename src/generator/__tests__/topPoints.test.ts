import { describe, expect, it } from 'vitest'
import { generateFootprint, type Point2 } from '../footprint'
import { DEFAULT_PARAMS, PARAM_RANGES } from '../params'
import { createRng } from '../random'
import { interiorPoints, topPoints, topTriangles } from '../topPoints'

const SEEDS = [1, 2, 3, 42, 1000]
const SPACING = 0.5
// stretched hard with big lobes, for outlines with long thin parts
const STRETCHED = {
  ...DEFAULT_PARAMS,
  footprintElongation: 3,
  footprintLobeChance: 1,
  footprintLobeSize: 1,
}

// a noisy, spiky outline whose own points crowd some of its edges
const SPIKY = {
  ...DEFAULT_PARAMS,
  footprintIrregularity: 1,
  footprintWarp: 2,
  footprintElongation: 2,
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
        const points = interiorPoints(footprint, createRng(seed), SPACING)
        expect(points.length).toBeGreaterThan(100)
        for (const point of points) {
          expect(insidePolygon(footprint, point)).toBe(true)
        }
      }
    }
  })

  it('gives the same points for the same seed', () => {
    const footprint = generateFootprint(createRng(42), DEFAULT_PARAMS)
    const first = interiorPoints(footprint, createRng(42), SPACING)
    const second = interiorPoints(footprint, createRng(42), SPACING)
    expect(second).toEqual(first)
  })
})

describe('topPoints', () => {
  it('starts with the outline itself, then the interior', () => {
    for (const seed of SEEDS) {
      const footprint = generateFootprint(createRng(seed), DEFAULT_PARAMS)
      const points = topPoints(footprint, createRng(seed), DEFAULT_PARAMS)
      expect(points.slice(0, footprint.length)).toEqual(footprint)
      const interior = points.slice(footprint.length)
      expect(interior.length).toBeGreaterThan(100)
      for (const point of interior) {
        expect(insidePolygon(footprint, point)).toBe(true)
      }
    }
  })

  it('leaves room inside at the fewest outline points the params allow', () => {
    // stretched, jagged and spaced out as far as the ranges go. below the min,
    // outlines like these sometimes lost every interior point to the outline
    // and came out flat
    const params = {
      ...STRETCHED,
      footprintPoints: PARAM_RANGES.footprintPoints.min,
      topPointSpacing: PARAM_RANGES.topPointSpacing.max,
      footprintIrregularity: 1,
      footprintWarp: 2,
    }
    for (let seed = 0; seed < 300; seed++) {
      const footprint = generateFootprint(createRng(seed), params)
      const points = topPoints(footprint, createRng(seed), params)
      expect(points.length, `seed ${seed}`).toBeGreaterThan(footprint.length)
    }
  })

  it('spaces the points in proportion to the footprint radius', () => {
    // a bigger island gets the same number of points, just further apart
    const counts = [3, 12].map((footprintRadius) => {
      const params = { ...DEFAULT_PARAMS, footprintRadius }
      const footprint = generateFootprint(createRng(42), params)
      return topPoints(footprint, createRng(42), params).length
    })
    expect(counts[1]).toBe(counts[0])
  })
})

function smallestAngle(a: Point2, b: Point2, c: Point2) {
  function angleAt(corner: Point2, first: Point2, second: Point2) {
    const [aX, aY] = [first.x - corner.x, first.y - corner.y]
    const [bX, bY] = [second.x - corner.x, second.y - corner.y]
    const cosine = (aX * bX + aY * bY) / Math.hypot(aX, aY) / Math.hypot(bX, bY)
    return (Math.acos(cosine) * 180) / Math.PI
  }
  return Math.min(angleAt(a, b, c), angleAt(b, c, a), angleAt(c, a, b))
}

describe('topTriangles', () => {
  it('covers the footprint exactly and closes along every outline edge', () => {
    for (const params of [DEFAULT_PARAMS, STRETCHED, SPIKY]) {
      for (const seed of SEEDS) {
        const footprint = generateFootprint(createRng(seed), params)
        const points = topPoints(footprint, createRng(seed), params)
        const triangles = topTriangles(points, footprint)
        const edgeCounts = new Map<string, number>()
        let area = 0
        for (const [a, b, c] of triangles) {
          const [pa, pb, pc] = [points[a], points[b], points[c]]
          const twiceArea =
            (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x)
          expect(twiceArea).toBeGreaterThan(0)
          area += twiceArea / 2
          for (const edge of [`${a} ${b}`, `${b} ${c}`, `${c} ${a}`]) {
            edgeCounts.set(edge, (edgeCounts.get(edge) ?? 0) + 1)
          }
        }
        // each outline edge once, going round the same way the outline does
        const count = footprint.length
        const outlineEdges = new Set(
          footprint.map((_, index) => `${index} ${(index + 1) % count}`),
        )
        for (const edge of outlineEdges) expect(edgeCounts.get(edge)).toBe(1)
        // and every other edge between two triangles going opposite ways
        for (const [edge, edgeCount] of edgeCounts) {
          expect(edgeCount).toBe(1)
          if (outlineEdges.has(edge)) continue
          const [from, to] = edge.split(' ')
          expect(edgeCounts.has(`${to} ${from}`), edge).toBe(true)
        }
        let outlineArea = 0
        footprint.forEach((point, index) => {
          const next = footprint[(index + 1) % count]
          outlineArea += (point.x * next.y - next.x * point.y) / 2
        })
        expect(area).toBeCloseTo(outlineArea, 6)
      }
    }
  })

  it('keeps the triangles along the outline from turning into slivers', () => {
    for (let seed = 0; seed < 30; seed++) {
      const footprint = generateFootprint(createRng(seed), DEFAULT_PARAMS)
      const points = topPoints(footprint, createRng(seed), DEFAULT_PARAMS)
      for (const [a, b, c] of topTriangles(points, footprint)) {
        if (Math.min(a, b, c) >= footprint.length) continue
        // the interior's smallest angles bottom out around 10 degrees
        const angle = smallestAngle(points[a], points[b], points[c])
        expect(angle, `seed ${seed}`).toBeGreaterThan(8)
      }
    }
  })
})
