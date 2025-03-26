import type { Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { IslandParams } from './params'
import type { Rng } from './random'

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
  rng: Rng,
  params: IslandParams,
): Underside {
  const ringCount = params.undersideRingCount
  const noise = createNoise2D(rng)
  // full depth below the rim, where the taper closes in on the center
  const depth = params.undersideDepthRatio * averageRadius(footprint)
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
    const wobble = params.undersideNoiseShare * Math.min(gapAbove, gapBelow)
    rings.push(
      footprint.map((point) => {
        const bumps = noise(
          point.x * scale * params.undersideNoiseFrequency,
          point.y * scale * params.undersideNoiseFrequency,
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
