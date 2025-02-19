import type { Point2 } from './footprint'

export type RingLayout = {
  center: Point2
  // innermost first. the last ring is the footprint itself
  rings: Point2[][]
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
