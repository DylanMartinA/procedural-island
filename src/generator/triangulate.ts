import type { Point2 } from './footprint'

// indices into the points passed in, counter-clockwise
export type Triangle = [number, number, number]

// a triangle plus what's needed to test whether a point is inside its
// circumcircle. for triangles touching a corner at infinity that circle has
// opened up into a half-plane, inside meaning normal . (point - origin) > 0
type WorkingTriangle = { corners: Triangle } & (
  | { centerX: number; centerY: number; radiusSquared: number }
  | { originX: number; originY: number; normalX: number; normalY: number }
)

// the corners of the starting triangle, as directions to points infinitely
// far away. a finite starting triangle, even one 100 times the size of the
// points, regularly cut triangles off the convex hull
const SUPER_DIRECTIONS: Point2[] = [
  { x: 0, y: 1 },
  { x: -Math.sqrt(3) / 2, y: -0.5 },
  { x: Math.sqrt(3) / 2, y: -0.5 },
]

type HoleEdge = { from: number; to: number; owner: WorkingTriangle }

// bowyer-watson. starts from a triangle around everything, then adds points
// one at a time: each one knocks out the triangles whose circumcircle it falls
// inside, and the hole left behind gets refilled with a fan out to the new
// point. every triangle gets checked for every point, fine at a few thousand
export function triangulate(points: Point2[]): Triangle[] {
  const pointCount = points.length
  const vertexCount = pointCount + SUPER_DIRECTIONS.length
  const [top, left, right] = [pointCount, pointCount + 1, pointCount + 2]

  function isSuper(vertex: number) {
    return vertex >= pointCount
  }

  // strictly left of the edge going from -> to. an end at infinity makes the
  // edge a ray along its direction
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

  // the hole's outline is every edge only one removed triangle has. the rest
  // sat between two removed triangles, inside the hole. each edge keeps the
  // direction its triangle went round in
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
      // turned so the corner at infinity comes last. its circle opens out
      // into everything left of the edge between the other two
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
    // with two corners at infinity the circle opens out away from the third
    // direction, through the one real corner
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
    // points that are nearly on one circle, like an outline with no noise on
    // it, get circle tests that don't agree with each other, and the hole can
    // come out with edges the new point isn't left of. the fan off those would
    // be flipped, so their triangles go back in until every edge faces it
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

// flips edges until every one of the given edges is in the triangulation.
// for each missing edge, the edges crossing it get flipped one at a time, and
// any flip that still crosses goes back in the queue. a crossing edge whose
// two triangles make a dent rather than a convex quad can't be flipped yet,
// so it waits its turn. the edges given can't cross each other or run
// through a point
export function insertEdges(
  points: Point2[],
  triangles: Triangle[],
  edges: [number, number][],
) {
  const result = triangles.map((triangle): Triangle => [...triangle])
  const vertexCount = points.length
  // each directed edge belongs to exactly one triangle, the one it goes
  // counter-clockwise round. its twin going the other way is the neighbor
  const owners = new Map<number, number>()
  function key(from: number, to: number) {
    return from * vertexCount + to
  }
  function claim(triangle: number) {
    const [a, b, c] = result[triangle]
    owners.set(key(a, b), triangle)
    owners.set(key(b, c), triangle)
    owners.set(key(c, a), triangle)
  }
  result.forEach((_, triangle) => claim(triangle))

  function opposite(triangle: number, from: number, to: number) {
    return result[triangle].find((corner) => corner !== from && corner !== to)!
  }

  function crosses(a: number, b: number, c: number, d: number) {
    const [pa, pb, pc, pd] = [points[a], points[b], points[c], points[d]]
    return (
      turn(pa, pb, pc) * turn(pa, pb, pd) < 0 &&
      turn(pc, pd, pa) * turn(pc, pd, pb) < 0
    )
  }

  for (const [start, end] of edges) {
    if (owners.has(key(start, end)) || owners.has(key(end, start))) continue
    const crossing: [number, number][] = []
    for (const directed of owners.keys()) {
      const from = Math.floor(directed / vertexCount)
      const to = directed % vertexCount
      if (from < to && crosses(from, to, start, end)) crossing.push([from, to])
    }
    while (crossing.length > 0) {
      const [from, to] = crossing.shift()!
      const first = owners.get(key(from, to))!
      const second = owners.get(key(to, from))!
      const left = opposite(first, from, to)
      const right = opposite(second, to, from)
      if (!crosses(left, right, from, to)) {
        crossing.push([from, to])
        continue
      }
      owners.delete(key(from, to))
      owners.delete(key(to, from))
      // the quad from -> right -> to -> left, split the other way
      result[first] = [from, right, left]
      result[second] = [right, to, left]
      claim(first)
      claim(second)
      if (crosses(left, right, start, end)) crossing.push([left, right])
    }
  }
  return result
}

// positive when origin -> a -> b turns counter-clockwise
function turn(origin: Point2, a: Point2, b: Point2) {
  return (
    (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x)
  )
}
