import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

export type Point2 = { x: number; y: number }

// noise reaches about -1, so any irregularity past 1 can push a point through
// the center and flip that part of the outline inside out
export const MIN_RADIUS_FRACTION = 0.25

export function generateFootprint(rng: Rng, params: IslandParams) {
  const baseRadius = params.footprintRadius
  const pointCount = params.footprintPoints
  const noise = createNoise2D(rng)
  const outline: Point2[] = []
  for (let index = 0; index < pointCount; index++) {
    const angle = (index / pointCount) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    // walking a circle through the noise instead of a line means the last
    // point lands back next to the first, no seam at 0/2pi
    const offset = noise(
      cos * params.footprintNoiseFrequency,
      sin * params.footprintNoiseFrequency,
    )
    const radius = Math.max(
      baseRadius * (1 + params.footprintIrregularity * offset),
      baseRadius * MIN_RADIUS_FRACTION,
    )
    outline.push({ x: cos * radius, y: sin * radius })
  }
  return outline
}
