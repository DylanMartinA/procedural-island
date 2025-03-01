import type { Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { Rng } from './random'

// full depth below the rim, where the taper closes in on the center, as a
// multiple of the footprint's average radius so wider islands hang deeper.
// 1.32 keeps seed 42 at about the fixed depth of 8 it had before
const DEPTH_TO_RADIUS = 1.32
const RADIUS_NOISE_FREQUENCY = 0.5
// how much of the gap to the nearer neighboring ring a point can move. under
// half, so two neighbors leaning toward each other still can't meet
const RADIUS_NOISE_SHARE = 0.4

export type Underside = {
  // top to bottom, each one the footprint scaled in toward the center
  rings: Point2[][]
  // how far below the rim each ring sits
  depths: number[]
  // the point the rings close down to, straight below the center
  tip: Point2
  tipDepth: number
}

export function buildUnderside(
  footprint: Point2[],
  ringCount: number,
  rng: Rng,
): Underside {
  const noise = createNoise2D(rng)
  const depth = DEPTH_TO_RADIUS * averageRadius(footprint)
  const rings: Point2[][] = []
  const depths: number[] = []
  for (let ring = 1; ring <= ringCount; ring++) {
    // the scale hits 0 at full depth, so the last ring stops a step short of it
    const depthFraction = ring / (ringCount + 1)
    const scale = taperScale(depthFraction)
    // past the first and last rings taperScale gives 1 and 0, the rim and the
    // center, so the end rings get the right gaps too
    const gapAbove = taperScale((ring - 1) / (ringCount + 1)) - scale
    const gapBelow = scale - taperScale((ring + 1) / (ringCount + 1))
    const wobble = RADIUS_NOISE_SHARE * Math.min(gapAbove, gapBelow)
    rings.push(
      footprint.map((point) => {
        const bumps = noise(
          point.x * scale * RADIUS_NOISE_FREQUENCY,
          point.y * scale * RADIUS_NOISE_FREQUENCY,
        )
        const pointScale = scale + wobble * bumps
        return { x: point.x * pointScale, y: point.y * pointScale }
      }),
    )
    depths.push(depthFraction * depth)
  }
  return { rings, depths, tip: { x: 0, y: 0 }, tipDepth: depth }
}

function averageRadius(footprint: Point2[]) {
  let total = 0
  for (const point of footprint) {
    total += Math.sqrt(point.x * point.x + point.y * point.y)
  }
  return total / footprint.length
}

// 1 at the rim down to 0 at full depth. squared so the sides stay steep under
// the rim and pull in faster toward the bottom, like an upside down cone with
// the edges rounded over
function taperScale(depthFraction: number) {
  return 1 - depthFraction * depthFraction
}
