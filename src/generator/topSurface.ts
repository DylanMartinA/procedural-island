import type { Point2 } from './footprint'

const PLATEAU_HEIGHT = 1.2
// outer fraction of the radius that slopes from the plateau down to the rim
const EDGE_BAND = 0.3

export type RingLayout = {
  center: Point2
  // innermost first. the last ring is the footprint itself
  rings: Point2[][]
}

// same shape as RingLayout, one height per point
export type RingHeights = {
  center: number
  rings: number[][]
}

// ring k is the footprint scaled by k / ringCount, so point i sits at the same
// angle on every ring and neighboring rings pair up point for point
export function buildRingLayout(
  footprint: Point2[],
  ringCount: number,
): RingLayout {
  const rings: Point2[][] = []
  for (let ring = 1; ring <= ringCount; ring++) {
    const scale = ring / ringCount
    rings.push(
      footprint.map((point) => ({ x: point.x * scale, y: point.y * scale })),
    )
  }
  // footprints are generated around the origin
  return { center: { x: 0, y: 0 }, rings }
}

export function topSurfaceHeights(layout: RingLayout): RingHeights {
  const ringCount = layout.rings.length
  return {
    center: PLATEAU_HEIGHT * edgeFalloff(0),
    rings: layout.rings.map((ring, index) => {
      const falloff = edgeFalloff((index + 1) / ringCount)
      return ring.map(() => PLATEAU_HEIGHT * falloff)
    }),
  }
}

// 1 across the plateau, ramping down to exactly 0 at the rim
function edgeFalloff(radialFraction: number) {
  const bandStart = 1 - EDGE_BAND
  if (radialFraction <= bandStart) return 1
  return (1 - radialFraction) / EDGE_BAND
}
