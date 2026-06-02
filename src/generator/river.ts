import type { Point2 } from './footprint'
import type { Rng } from './random'
import { distanceToOutline } from './terrain'

// shares of the top's highest point and of the farthest any top point gets
// from the rim
const SOURCE_MIN_HEIGHT = 0.6
const SOURCE_MIN_INSET = 0.5

export type River = {
  // top vertex the river starts from
  source: number
}

// a top point picked at random from the ones high up and well in from the
// rim, or undefined when none are both
export function pickRiverSource(
  points: Point2[],
  heights: number[],
  footprint: Point2[],
  rng: Rng,
) {
  const insets = points.map((point) => distanceToOutline(point, footprint))
  const peak = Math.max(...heights)
  const deepest = Math.max(...insets)
  const candidates: number[] = []
  for (let vertex = footprint.length; vertex < points.length; vertex++) {
    if (heights[vertex] < SOURCE_MIN_HEIGHT * peak) continue
    if (insets[vertex] < SOURCE_MIN_INSET * deepest) continue
    candidates.push(vertex)
  }
  if (candidates.length === 0) return undefined
  return candidates[rng.int(0, candidates.length - 1)]
}
