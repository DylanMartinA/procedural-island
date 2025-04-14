import { footprintRadiusAt, type Point2 } from './footprint'
import type { IslandParams } from './params'
import type { Rng } from './random'
import { insertEdges, triangulate, type Triangle } from './triangulate'

// grid spacing as a fraction of the footprint radius. a fixed 0.5 put about
// 5000 points on a radius 16 island, 300ms to triangulate. the outline's own
// points spread out with the radius too, so this keeps the two matched
const POINT_SPACING = 0.08
// how far a point can wander from its grid spot, as a fraction of the spacing
// each way. under a half, so neighbors can't land on top of each other
const JITTER = 0.3
// closest a point can sit to the outline, as a fraction of the spacing. with
// nothing but the edge circles below, points slipped in right next to outline
// points and made slivers along the rim down to about 1 degree. at half a
// spacing the smallest angles there come out about as big as the interior's
const MIN_OUTLINE_DISTANCE = 0.5

// a jittered grid over the footprint's bounding box, keeping the points that
// land strictly inside it and clear of the outline. every grid spot draws its
// jitter whether it's kept or not, so the draws don't depend on the outline's
// shape
export function interiorPoints(footprint: Point2[], rng: Rng, spacing: number) {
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
  const firstColumn = Math.floor(minX / spacing)
  const lastColumn = Math.floor(maxX / spacing)
  const firstRow = Math.floor(minY / spacing)
  const lastRow = Math.floor(maxY / spacing)
  const points: Point2[] = []
  // spots sit in the middle of their grid cells, which keeps them off the
  // center, the one place footprintRadiusAt can't measure from
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      const point = {
        x: (column + 0.5 + rng.range(-JITTER, JITTER)) * spacing,
        y: (row + 0.5 + rng.range(-JITTER, JITTER)) * spacing,
      }
      const distance = Math.sqrt(point.x * point.x + point.y * point.y)
      if (distance >= footprintRadiusAt(footprint, point)) continue
      if (crowdsOutline(footprint, point, MIN_OUTLINE_DISTANCE * spacing)) {
        continue
      }
      points.push(point)
    }
  }
  return points
}

// the outline goes first, so outline point i is top point i. the underside
// hangs its rings off those same points, which is what lets the two halves
// meet without a seam
export function topPoints(footprint: Point2[], rng: Rng, params: IslandParams) {
  const spacing = params.footprintRadius * POINT_SPACING
  return [...footprint, ...interiorPoints(footprint, rng, spacing)]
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

// inside the circle that has an outline edge as its diameter, or closer to an
// edge than minDistance. an edge with nothing in its circle is always in the
// delaunay triangulation, so points in there are the ones that can push an
// edge out. the circles pinch to nothing where two edges meet though, which
// is where the distance comes in
function crowdsOutline(
  footprint: Point2[],
  point: Point2,
  minDistance: number,
) {
  return footprint.some((start, index) => {
    const end = footprint[(index + 1) % footprint.length]
    const toStartX = start.x - point.x
    const toStartY = start.y - point.y
    const toEndX = end.x - point.x
    const toEndY = end.y - point.y
    // the edge's ends are at least a right angle apart seen from the point
    if (toStartX * toEndX + toStartY * toEndY <= 0) return true
    // nearest spot on the edge, as a fraction of the way from start to end
    const edgeX = end.x - start.x
    const edgeY = end.y - start.y
    const along = Math.min(
      Math.max(
        -(toStartX * edgeX + toStartY * edgeY) /
          (edgeX * edgeX + edgeY * edgeY),
        0,
      ),
      1,
    )
    const offsetX = toStartX + along * edgeX
    const offsetY = toStartY + along * edgeY
    return offsetX * offsetX + offsetY * offsetY < minDistance * minDistance
  })
}
