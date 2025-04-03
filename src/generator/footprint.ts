import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

export type Point2 = { x: number; y: number }

// noise reaches about -1, so any irregularity past 1 can push a point through
// the center and flip that part of the outline inside out
export const MIN_RADIUS_FRACTION = 0.25

// the warp reads the same noise this far out instead of making a noise of its
// own, so it takes no rng draws and nothing after the footprint shifts
const WARP_SAMPLE_OFFSET = 31.7
// read at the radius noise's own frequency, the warp mostly just added more,
// spikier bumps. at half it reshapes the bumps that are already there
const WARP_FREQUENCY_RATIO = 0.5

export function generateFootprint(rng: Rng, params: IslandParams) {
  const baseRadius = params.footprintRadius
  const pointCount = params.footprintPoints
  const frequency = params.footprintNoiseFrequency
  const noise = createNoise2D(rng)
  // half a turn covers every axis, the stretch goes both ways along it
  const stretchAngle = rng.range(0, Math.PI)
  const outline: Point2[] = []
  for (let index = 0; index < pointCount; index++) {
    const angle = (index / pointCount) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    // walking a circle through the noise instead of a line means the last
    // point lands back next to the first, no seam at 0/2pi
    const sampleX = cos * frequency
    const sampleY = sin * frequency
    // domain warp. two more reads push the sample point around before the
    // radius is read there, which bunches some bumps together and stretches
    // others out, so the outline stops being an evenly lumpy circle
    const warpSampleX = sampleX * WARP_FREQUENCY_RATIO
    const warpSampleY = sampleY * WARP_FREQUENCY_RATIO
    const warpX = noise(warpSampleX + WARP_SAMPLE_OFFSET, warpSampleY)
    const warpY = noise(warpSampleX, warpSampleY + WARP_SAMPLE_OFFSET)
    const offset = noise(
      sampleX + params.footprintWarp * warpX,
      sampleY + params.footprintWarp * warpY,
    )
    const radius = Math.max(
      baseRadius * (1 + params.footprintIrregularity * offset),
      baseRadius * MIN_RADIUS_FRACTION,
    )
    const point = { x: cos * radius, y: sin * radius }
    outline.push(stretch(point, stretchAngle, params.footprintElongation))
  }
  return outline
}

// longer along the axis and narrower across it by the same factor, so the area
// stays the same. a linear map with a positive determinant (1 here) keeps the
// points in the same order around the center, so the outline stays one radius
// per angle
function stretch(point: Point2, axisAngle: number, elongation: number) {
  const axisX = Math.cos(axisAngle)
  const axisY = Math.sin(axisAngle)
  const factor = Math.sqrt(elongation)
  const along = (point.x * axisX + point.y * axisY) * factor
  const across = (point.y * axisX - point.x * axisY) / factor
  return {
    x: along * axisX - across * axisY,
    y: along * axisY + across * axisX,
  }
}
