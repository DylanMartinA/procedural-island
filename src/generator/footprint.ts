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

// radians either side of a lobe's center. 0.4 made pointed spurs, 0.9 just
// broad bulges. at 0.6, over 400 seeds, outlines with lobes had no more thin
// parts than ones without, so the spurs left come from the noise
const LOBE_HALF_WIDTH = 0.6

export function generateFootprint(rng: Rng, params: IslandParams) {
  const baseRadius = params.footprintRadius
  const pointCount = params.footprintPoints
  const frequency = params.footprintNoiseFrequency
  const noise = createNoise2D(rng)
  // half a turn covers every axis, the stretch goes both ways along it
  const stretchAngle = rng.range(0, Math.PI)
  const lobeAngles = placeLobes(rng, params.footprintLobeChance)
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
    let lobes = 0
    for (const lobeAngle of lobeAngles) lobes += lobeBump(angle, lobeAngle)
    const shape =
      1 +
      params.footprintIrregularity * offset +
      params.footprintLobeSize * lobes
    const radius = baseRadius * Math.max(shape, MIN_RADIUS_FRACTION)
    const point = { x: cos * radius, y: sin * radius }
    outline.push(stretch(point, stretchAngle, params.footprintElongation))
  }
  return outline
}

// distance from the center to the outline, along the ray out through point.
// the outline is one radius per angle, so exactly one of its edges crosses
// that ray. point can't be the center itself, which has no direction
export function footprintRadiusAt(footprint: Point2[], point: Point2) {
  const count = footprint.length
  const edge = footprint.findIndex(
    (start, index) =>
      cross(start, point) >= 0 &&
      cross(point, footprint[(index + 1) % count]) > 0,
  )
  const start = footprint[edge]
  const end = footprint[(edge + 1) % count]
  // distance * direction = start + s * (end - start), crossed with the edge
  // to get rid of s
  const along = { x: end.x - start.x, y: end.y - start.y }
  const length = Math.sqrt(point.x * point.x + point.y * point.y)
  return (cross(start, end) * length) / cross(point, along)
}

function cross(a: Point2, b: Point2) {
  return a.x * b.y - a.y * b.x
}

export function averageRadius(outline: Point2[]) {
  let total = 0
  for (const point of outline) {
    total += Math.sqrt(point.x * point.x + point.y * point.y)
  }
  return total / outline.length
}

// always the same draws whatever the chance, so dragging the chance slider
// doesn't reshuffle the noise drawn after the footprint
function placeLobes(rng: Rng, chance: number) {
  const roll = rng.next()
  const twoLobes = rng.next() < 0.5
  const firstAngle = rng.range(0, Math.PI * 2)
  // at least a quarter turn round, so the two never overlap into one big lobe
  const secondAngle = firstAngle + rng.range(Math.PI / 2, Math.PI * 1.5)
  if (roll >= chance) return []
  return twoLobes ? [firstAngle, secondAngle] : [firstAngle]
}

// raised cosine, 1 at the lobe's center easing to 0 at the half width with no
// kink where it meets the rest of the outline
function lobeBump(angle: number, lobeAngle: number) {
  const turn = Math.PI * 2
  // wrapped into [-pi, pi] so a lobe near 0 reaches across the seam
  const difference = angle - lobeAngle
  const distance = Math.abs(difference - turn * Math.round(difference / turn))
  if (distance >= LOBE_HALF_WIDTH) return 0
  return (1 + Math.cos((Math.PI * distance) / LOBE_HALF_WIDTH)) / 2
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
