import type { Point2 } from './footprint'
import { turn, type Triangle } from './triangulate'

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
