import { footprintRadiusAt, type Point2 } from './footprint'
import type { Rng } from './random'

// world units between neighboring grid points
const POINT_SPACING = 0.5
// how far a point can wander from its grid spot, as a fraction of the spacing
// each way. under a half, so neighbors can't land on top of each other
const JITTER = 0.3

// a jittered grid over the footprint's bounding box, keeping the points that
// land strictly inside it. every grid spot draws its jitter whether it's kept
// or not, so the draws don't depend on the outline's shape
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
      if (distance < footprintRadiusAt(footprint, point)) points.push(point)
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
