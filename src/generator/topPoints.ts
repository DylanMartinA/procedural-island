import { footprintRadiusAt, type Point2 } from './footprint'
import type { Rng } from './random'
import { insertEdges, triangulate, type Triangle } from './triangulate'

// world units between neighboring grid points
const POINT_SPACING = 0.5
// how far a point can wander from its grid spot, as a fraction of the spacing
// each way. under a half, so neighbors can't land on top of each other
const JITTER = 0.3

// a jittered grid over the footprint's bounding box, keeping the points that
// land strictly inside it and clear of the outline. every grid spot draws its
// jitter whether it's kept or not, so the draws don't depend on the outline's
// shape
export function interiorPoints(footprint: Point2[], rng: Rng) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of footprint) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  const points: Point2[] = []
  // spots sit in the middle of their grid cells, which keeps them off the
  // center, the one place footprintRadiusAt can't measure from
  for (
    let row = Math.floor(minY / POINT_SPACING);
    row * POINT_SPACING < maxY;
    row++
  ) {
    for (
      let column = Math.floor(minX / POINT_SPACING);
      column * POINT_SPACING < maxX;
      column++
    ) {
      const point = {
        x: (column + 0.5 + rng.range(-JITTER, JITTER)) * POINT_SPACING,
        y: (row + 0.5 + rng.range(-JITTER, JITTER)) * POINT_SPACING,
      }
      const distance = Math.sqrt(point.x * point.x + point.y * point.y)
      if (distance >= footprintRadiusAt(footprint, point)) continue
      if (crowdsOutline(footprint, point)) continue
      points.push(point)
    }
  }
  return points
}

// the outline goes first, so outline point i is top point i. the underside
// hangs its rings off those same points, which is what lets the two halves
// meet without a seam
export function topPoints(footprint: Point2[], rng: Rng) {
  return [...footprint, ...interiorPoints(footprint, rng)]
}

// delaunay triangles over the top points, with the ones outside the footprint
// dropped. that only works if every outline edge is a triangle edge: then no
// triangle straddles the outline, and the centroid says which side it's on
export function topTriangles(
  points: Point2[],
  footprint: Point2[],
): Triangle[] {
  const outlineEdges = footprint.map((_, index): [number, number] => [
    index,
    (index + 1) % footprint.length,
  ])
  // keeping the interior clear of the outline is enough for its edges to come
  // out of the triangulation on their own at the defaults. thin spikes and
  // hard stretching crowd an edge with the outline's own points across the
  // way though, so those get flipped back in
  const triangles = insertEdges(points, triangulate(points), outlineEdges)
  return triangles.filter(([a, b, c]) => {
    const centroid = {
      x: (points[a].x + points[b].x + points[c].x) / 3,
      y: (points[a].y + points[b].y + points[c].y) / 3,
    }
    const distance = Math.sqrt(
      centroid.x * centroid.x + centroid.y * centroid.y,
    )
    return distance < footprintRadiusAt(footprint, centroid)
  })
}

// inside the circle that has an outline edge as its diameter. an edge with
// nothing in that circle is always in the delaunay triangulation, so points in
// there are the ones that can push an edge out
function crowdsOutline(footprint: Point2[], point: Point2) {
  return footprint.some((start, index) => {
    const end = footprint[(index + 1) % footprint.length]
    const toStartX = start.x - point.x
    const toStartY = start.y - point.y
    const toEndX = end.x - point.x
    const toEndY = end.y - point.y
    // the edge's ends are at least a right angle apart seen from the point
    return toStartX * toEndX + toStartY * toEndY <= 0
  })
}
