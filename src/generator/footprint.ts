import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

export type Point2 = { x: number; y: number }

// past irregularity 1 the noise could push points through the center
export const MIN_RADIUS_FRACTION = 0.25

// reads the same noise this far off, so the warp takes no rng draws
const WARP_SAMPLE_OFFSET = 31.7
// at half frequency it reshapes the bumps instead of adding spikier ones
const WARP_FREQUENCY_RATIO = 0.5

// radians either side of a lobe's center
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
    // a circle through the noise, so the last point meets the first seamlessly
    const sampleX = cos * frequency
    const sampleY = sin * frequency
    // domain warp, bunching some bumps together and stretching others out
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

// point can't be the center itself, which has no direction
export function footprintRadiusAt(footprint: Point2[], point: Point2) {
  const count = footprint.length
  const edge = footprint.findIndex(
    (start, index) =>
      cross(start, point) >= 0 &&
      cross(point, footprint[(index + 1) % count]) > 0,
  )
  const start = footprint[edge]
  const end = footprint[(edge + 1) % count]
  // distance * direction = start + s * along, crossed with along to drop s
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

// the same draws at any chance, so the slider doesn't reshuffle later ones
function placeLobes(rng: Rng, chance: number) {
  const roll = rng.next()
  const twoLobes = rng.next() < 0.5
  const firstAngle = rng.range(0, Math.PI * 2)
  // at least a quarter turn round, so the two never overlap into one big lobe
  const secondAngle = firstAngle + rng.range(Math.PI / 2, Math.PI * 1.5)
  if (roll >= chance) return []
  return twoLobes ? [firstAngle, secondAngle] : [firstAngle]
}

// raised cosine, so a lobe meets the rest of the outline with no kink
function lobeBump(angle: number, lobeAngle: number) {
  const turn = Math.PI * 2
  // wrapped into [-pi, pi] so a lobe near 0 reaches across the seam
  const difference = angle - lobeAngle
  const distance = Math.abs(difference - turn * Math.round(difference / turn))
  if (distance >= LOBE_HALF_WIDTH) return 0
  return (1 + Math.cos((Math.PI * distance) / LOBE_HALF_WIDTH)) / 2
}

// determinant 1 keeps the area and the points' order, so it stays star-shaped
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
