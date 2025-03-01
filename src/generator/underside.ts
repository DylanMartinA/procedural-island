import type { Point2 } from './footprint'

// full depth below the rim, where the taper closes in on the center
const UNDERSIDE_DEPTH = 8

export type Underside = {
  // top to bottom, each one the footprint scaled in toward the center
  rings: Point2[][]
  // how far below the rim each ring sits
  depths: number[]
}

export function buildUnderside(
  footprint: Point2[],
  ringCount: number,
): Underside {
  const rings: Point2[][] = []
  const depths: number[] = []
  for (let ring = 1; ring <= ringCount; ring++) {
    // the scale hits 0 at full depth, so the last ring stops a step short of it
    const depthFraction = ring / (ringCount + 1)
    const scale = taperScale(depthFraction)
    rings.push(
      footprint.map((point) => ({ x: point.x * scale, y: point.y * scale })),
    )
    depths.push(depthFraction * UNDERSIDE_DEPTH)
  }
  return { rings, depths }
}

// 1 at the rim down to 0 at full depth. squared so the sides stay steep under
// the rim and pull in faster toward the bottom, like an upside down cone with
// the edges rounded over
function taperScale(depthFraction: number) {
  return 1 - depthFraction * depthFraction
}
