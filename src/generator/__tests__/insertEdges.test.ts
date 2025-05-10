import { describe, expect, it } from 'vitest'
import type { Point2 } from '../footprint'
import { insertEdges } from '../insertEdges'
import { createRng } from '../random'
import { triangulate, type Triangle } from '../triangulate'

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
