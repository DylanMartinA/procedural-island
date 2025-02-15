import { createNoise2D } from './noise'
import type { Rng } from './random'

export type Point2 = { x: number; y: number }

// radius of the circle traced through noise space. bigger means more, smaller
// bumps. 0.8 was already getting wiggly, 0.5 mostly gave lumpy circles
const OUTLINE_NOISE_FREQUENCY = 0.65

export function generateFootprint(
  rng: Rng,
  baseRadius: number,
  irregularity: number,
  pointCount: number,
) {
  const noise = createNoise2D(rng)
  const outline: Point2[] = []
  for (let index = 0; index < pointCount; index++) {
    const angle = (index / pointCount) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    // walking a circle through the noise instead of a line means the last
    // point lands back next to the first, no seam at 0/2pi
    const offset = noise(
      cos * OUTLINE_NOISE_FREQUENCY,
      sin * OUTLINE_NOISE_FREQUENCY,
    )
    const radius = baseRadius * (1 + irregularity * offset)
    outline.push({ x: cos * radius, y: sin * radius })
  }
  return outline
}
