import { footprintRadiusAt, type Point2 } from './footprint'
import type { IslandParams } from './params'
import type { Rng } from './random'
import { insertEdges } from './insertEdges'
import { triangulate, type Triangle } from './triangulate'

// a fraction of the spacing each way, under half so neighbors can't meet
const JITTER = 0.3
// a fraction of the spacing. points closer than this made slivers along the rim
export const MIN_OUTLINE_DISTANCE = 0.5

// every spot draws its jitter, kept or not, so draws don't follow the outline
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
  // cell middles keep spots off the center, which footprintRadiusAt can't take
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      const point = {
        x: (column + 0.5 + rng.range(-JITTER, JITTER)) * spacing,
        y: (row + 0.5 + rng.range(-JITTER, JITTER)) * spacing,
      }
      if (isClearInside(footprint, point, spacing)) points.push(point)
    }
  }
  return points
}

export function isClearInside(
  footprint: Point2[],
  point: Point2,
  spacing: number,
) {
  const distance = Math.sqrt(point.x * point.x + point.y * point.y)
  if (distance >= footprintRadiusAt(footprint, point)) return false
  return !crowdsOutline(footprint, point, MIN_OUTLINE_DISTANCE * spacing)
}

// outline first, so outline point i is top point i, which the underside uses
export function topPoints(footprint: Point2[], rng: Rng, params: IslandParams) {
  const spacing = params.footprintRadius * params.topPointSpacing
  return [...footprint, ...interiorPoints(footprint, rng, spacing)]
}

// dropping by centroid only works once every outline edge is a triangle edge
export function topTriangles(
  points: Point2[],
  footprint: Point2[],
  channelEdges: [number, number][] = [],
): Triangle[] {
  const outlineEdges = footprint.map((_, index): [number, number] => [
    index,
    (index + 1) % footprint.length,
  ])
  // spikes and hard stretching can still knock outline edges out, so flip them
  const triangles = insertEdges(points, triangulate(points), [
    ...outlineEdges,
    ...channelEdges,
  ])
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

// inside the circle on an edge's diameter, which can knock the edge out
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
