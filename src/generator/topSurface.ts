import type { Point2 } from './footprint'
import { createNoise2D } from './noise'
import type { Rng } from './random'

const PLATEAU_HEIGHT = 1.2
// outer fraction of the radius that slopes from the plateau down to the rim.
// at 0.3 only about 5 rings crossed the band, too few for smoothstep to round
// anything off, it just moved the crease out a ring
const EDGE_BAND = 0.45
const HEIGHT_NOISE_FREQUENCY = 0.25
// kept below PLATEAU_HEIGHT so the noise can't pull the interior under the rim
const HEIGHT_NOISE_AMPLITUDE = 0.5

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

export function topSurfaceHeights(layout: RingLayout, rng: Rng): RingHeights {
  const noise = createNoise2D(rng)

  // the noise is scaled by the falloff too, so the rim stays pinned at 0
  function heightAt(point: Point2, falloff: number) {
    const bumps = noise(
      point.x * HEIGHT_NOISE_FREQUENCY,
      point.y * HEIGHT_NOISE_FREQUENCY,
    )
    return falloff * (PLATEAU_HEIGHT + HEIGHT_NOISE_AMPLITUDE * bumps)
  }

  const ringCount = layout.rings.length
  return {
    center: heightAt(layout.center, edgeFalloff(0)),
    rings: layout.rings.map((ring, index) => {
      const falloff = edgeFalloff((index + 1) / ringCount)
      return ring.map((point) => heightAt(point, falloff))
    }),
  }
}

// 1 across the plateau, easing down to exactly 0 at the rim. smoothstep so the
// slope is 0 at both ends of the band and the plateau doesn't fold into it
function edgeFalloff(radialFraction: number) {
  const bandStart = 1 - EDGE_BAND
  if (radialFraction <= bandStart) return 1
  // measured in from the rim so the rim comes out as exactly 0
  const inset = (1 - radialFraction) / EDGE_BAND
  return inset * inset * (3 - 2 * inset)
}
