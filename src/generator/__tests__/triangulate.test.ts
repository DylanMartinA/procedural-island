import { describe, expect, it } from 'vitest'
import type { Point2 } from '../footprint'
import { createRng } from '../random'
import { insertEdges, triangulate, type Triangle } from '../triangulate'

const SIZES = [3, 10, 100, 500]

function randomPoints(seed: number, count: number) {
  const rng = createRng(seed)
  return Array.from({ length: count }, () => ({
    x: rng.range(-10, 10),
    y: rng.range(-10, 10),
  }))
}

function turn(origin: Point2, a: Point2, b: Point2) {
  return (
    (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x)
  )
}

// monotone chain, dropping points that sit on a hull edge
function hullSize(points: Point2[]) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  function halfHull(ordered: Point2[]) {
    const hull: Point2[] = []
    for (const point of ordered) {
      while (
        hull.length >= 2 &&
        turn(hull[hull.length - 2], hull[hull.length - 1], point) <= 0
      ) {
        hull.pop()
      }
      hull.push(point)
    }
    return hull.length - 1
  }
  return halfHull(sorted) + halfHull(sorted.reverse())
}

// positive when the point is inside the circle through a, b and c, given
// they go round counter-clockwise
function inCircle(a: Point2, b: Point2, c: Point2, point: Point2) {
  const [aX, aY, bX, bY, cX, cY] = [
    a.x - point.x,
    a.y - point.y,
    b.x - point.x,
    b.y - point.y,
    c.x - point.x,
    c.y - point.y,
  ]
  return (
    (aX * aX + aY * aY) * (bX * cY - cX * bY) -
    (bX * bX + bY * bY) * (aX * cY - cX * aY) +
    (cX * cX + cY * cY) * (aX * bY - bX * aY)
  )
}

describe('triangulate', () => {
  it('leaves every circumcircle empty', () => {
    for (const count of SIZES) {
      const points = randomPoints(count, count)
      for (const [a, b, c] of triangulate(points)) {
        points.forEach((point, index) => {
          if (index === a || index === b || index === c) return
          const inside = inCircle(points[a], points[b], points[c], point)
          // a little slack for rounding on points right on a circle
          expect(inside, `point ${index} in ${a} ${b} ${c}`).toBeLessThan(1e-6)
        })
      }
    }
  })

  it('makes 2n - 2 - h triangles for n points with h on the hull', () => {
    for (const count of SIZES) {
      for (let seed = 0; seed < 10; seed++) {
        const points = randomPoints(seed * 1000 + count, count)
        const expected = 2 * count - 2 - hullSize(points)
        expect(triangulate(points), `seed ${seed}`).toHaveLength(expected)
      }
    }
  })

  it('winds every triangle counter-clockwise', () => {
    for (const count of SIZES) {
      const points = randomPoints(count, count)
      for (const [a, b, c] of triangulate(points)) {
        expect(turn(points[a], points[b], points[c])).toBeGreaterThan(0)
      }
    }
  })

  it('gives the same triangles for the same points', () => {
    const points = randomPoints(42, 300)
    expect(triangulate(points)).toEqual(triangulate(points))
  })

  // every circle test between these is a near tie. without the hole repair in
  // triangulate those turn triangles over
  it('still triangulates points that all sit on one circle', () => {
    const count = 64
    const points = Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2
      return { x: 6 * Math.cos(angle), y: 6 * Math.sin(angle) }
    })
    const triangles = triangulate(points)
    expect(triangles).toHaveLength(count - 2)
    let area = 0
    for (const [a, b, c] of triangles) {
      const twiceArea = turn(points[a], points[b], points[c])
      expect(twiceArea).toBeGreaterThan(0)
      area += twiceArea / 2
    }
    // a regular polygon's area, so nothing overlaps and nothing's missing
    const polygonArea = (count / 2) * 36 * Math.sin((Math.PI * 2) / count)
    expect(area).toBeCloseTo(polygonArea, 9)
  })
})

function totalArea(points: Point2[], triangles: Triangle[]) {
  let area = 0
  for (const [a, b, c] of triangles) {
    area += turn(points[a], points[b], points[c]) / 2
  }
  return area
}

describe('insertEdges', () => {
  it('flips in an edge running right across the triangulation', () => {
    const points = randomPoints(5, 200)
    const triangles = triangulate(points)
    const byX = points.map((_, index) => index)
    byX.sort((a, b) => points[a].x - points[b].x)
    const [leftmost, rightmost] = [byX[0], byX[byX.length - 1]]
    const result = insertEdges(points, triangles, [[leftmost, rightmost]])
    const hasEdge = result.some(
      (triangle) => triangle.includes(leftmost) && triangle.includes(rightmost),
    )
    expect(hasEdge).toBe(true)
    expect(result).toHaveLength(triangles.length)
    for (const [a, b, c] of result) {
      expect(turn(points[a], points[b], points[c])).toBeGreaterThan(0)
    }
    expect(totalArea(points, result)).toBeCloseTo(
      totalArea(points, triangles),
      9,
    )
  })

  it('leaves the triangulation alone when the edges are already there', () => {
    const points = randomPoints(6, 100)
    const triangles = triangulate(points)
    const [a, b] = triangles[0]
    expect(insertEdges(points, triangles, [[a, b]])).toEqual(triangles)
  })
})
