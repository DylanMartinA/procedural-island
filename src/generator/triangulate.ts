import type { Point2 } from './footprint'

// indices into the points passed in, counter-clockwise
export type Triangle = [number, number, number]

// a corner at infinity makes it a half-plane: normal . (p - origin) > 0
type WorkingTriangle = { corners: Triangle } & (
  | { centerX: number; centerY: number; radiusSquared: number }
  | { originX: number; originY: number; normalX: number; normalY: number }
)

// directions to corners at infinity. a finite triangle cut some off the hull
const SUPER_DIRECTIONS: Point2[] = [
  { x: 0, y: 1 },
  { x: -Math.sqrt(3) / 2, y: -0.5 },
  { x: Math.sqrt(3) / 2, y: -0.5 },
]

type HoleEdge = { from: number; to: number; owner: WorkingTriangle }

// bowyer-watson, testing every triangle for every point
export function triangulate(points: Point2[]): Triangle[] {
  const pointCount = points.length
  const vertexCount = pointCount + SUPER_DIRECTIONS.length
  const [top, left, right] = [pointCount, pointCount + 1, pointCount + 2]

  function isSuper(vertex: number) {
    return vertex >= pointCount
  }

  // strictly left of from -> to. an end at infinity makes the edge a ray
  function leftOf(from: number, to: number, point: Point2) {
    if (isSuper(from) && isSuper(to)) return true
    if (isSuper(to)) {
      const direction = SUPER_DIRECTIONS[to - pointCount]
      return cross(direction, point, points[from]) > 0
    }
    if (isSuper(from)) {
      const direction = SUPER_DIRECTIONS[from - pointCount]
      return cross(direction, point, points[to]) < 0
    }
    return turn(points[from], points[to], point) > 0
  }

  // edges only one removed triangle has, each going the way its triangle did
  function holeEdges(removed: Set<WorkingTriangle>) {
    const edges = new Map<number, HoleEdge | null>()
    for (const owner of removed) {
      const [a, b, c] = owner.corners
      for (const [from, to] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const key = Math.min(from, to) * vertexCount + Math.max(from, to)
        edges.set(key, edges.has(key) ? null : { from, to, owner })
      }
    }
    return [...edges.values()].filter((edge) => edge !== null)
  }

  function workingTriangle(corners: Triangle): WorkingTriangle {
    const superCount = corners.filter(isSuper).length
    if (superCount === 0) return withCircumcircle(points, corners)
    if (superCount === 1) {
      // infinite corner last. the circle opens out left of the other two's edge
      const turn = corners.findIndex(isSuper) + 1
      const a = points[corners[turn % 3]]
      const b = points[corners[(turn + 1) % 3]]
      return {
        corners,
        originX: a.x,
        originY: a.y,
        normalX: a.y - b.y,
        normalY: b.x - a.x,
      }
    }
    // two at infinity: it opens away from the third, through the real corner
    const real = points[corners.find((corner) => !isSuper(corner))!]
    const missing = [top, left, right].find(
      (corner) => !corners.includes(corner),
    )!
    const away = SUPER_DIRECTIONS[missing - pointCount]
    return {
      corners,
      originX: real.x,
      originY: real.y,
      normalX: -away.x,
      normalY: -away.y,
    }
  }

  // the first point is inside the starting triangle, so it starts as a fan
  let triangles = [
    workingTriangle([top, left, 0]),
    workingTriangle([left, right, 0]),
    workingTriangle([right, top, 0]),
  ]

  for (let index = 1; index < pointCount; index++) {
    const point = points[index]
    const removed = new Set(
      triangles.filter((triangle) => insideCircumcircle(triangle, point)),
    )
    // near-cocircular points can make a hole the fan would flip, so regrow it
    let edges = holeEdges(removed)
    let misfits = edges.filter((edge) => !leftOf(edge.from, edge.to, point))
    while (misfits.length > 0) {
      for (const edge of misfits) removed.delete(edge.owner)
      edges = holeEdges(removed)
      misfits = edges.filter((edge) => !leftOf(edge.from, edge.to, point))
    }
    triangles = triangles.filter((triangle) => !removed.has(triangle))
    for (const edge of edges) {
      triangles.push(workingTriangle([edge.from, edge.to, index]))
    }
  }

  const result: Triangle[] = []
  for (const { corners } of triangles) {
    if (!corners.some(isSuper)) result.push(corners)
  }
  return result
}

// z of (direction x (point - origin)), positive when the point is to the left
function cross(direction: Point2, point: Point2, origin: Point2) {
  return direction.x * (point.y - origin.y) - direction.y * (point.x - origin.x)
}

// strictly inside, so a point right on a circle leaves the triangle be
function insideCircumcircle(triangle: WorkingTriangle, point: Point2) {
  if ('radiusSquared' in triangle) {
    const offsetX = point.x - triangle.centerX
    const offsetY = point.y - triangle.centerY
    return offsetX * offsetX + offsetY * offsetY < triangle.radiusSquared
  }
  const offsetX = point.x - triangle.originX
  const offsetY = point.y - triangle.originY
  return triangle.normalX * offsetX + triangle.normalY * offsetY > 0
}

// worked out relative to the first corner to keep the numbers small
function withCircumcircle(points: Point2[], corners: Triangle) {
  const a = points[corners[0]]
  const b = points[corners[1]]
  const c = points[corners[2]]
  const bX = b.x - a.x
  const bY = b.y - a.y
  const cX = c.x - a.x
  const cY = c.y - a.y
  const twiceArea = bX * cY - bY * cX
  const bLengthSquared = bX * bX + bY * bY
  const cLengthSquared = cX * cX + cY * cY
  const centerX = (cY * bLengthSquared - bY * cLengthSquared) / (2 * twiceArea)
  const centerY = (bX * cLengthSquared - cX * bLengthSquared) / (2 * twiceArea)
  return {
    corners,
    centerX: a.x + centerX,
    centerY: a.y + centerY,
    radiusSquared: centerX * centerX + centerY * centerY,
  }
}

// positive when origin -> a -> b turns counter-clockwise
export function turn(origin: Point2, a: Point2, b: Point2) {
  return (
    (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x)
  )
}
